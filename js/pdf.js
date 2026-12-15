// From I(Q), the powder average of the volume (powder.js), to the total-scattering
// structure factor S(Q), the reduced structure function F(Q) = Q[S(Q) − 1] and the reduced
// pair distribution function G(r) = 4πr[ρ(r) − ρ₀] = (2/π) ∫ F(Q) sin(Qr) dQ, with the
// other real-space functions as conversions. Conventions: Peterson et al., J. Appl. Cryst.
// 54, 317 (2021), after Keen, J. Appl. Cryst. 34, 172 (2001); the ad hoc normalization of
// PDFgetX3 (Juhás et al., J. Appl. Cryst. 46, 560, 2013) and PDFgetN3 (J. Appl. Cryst. 51,
// 1492, 2018).
//
// S(Q) from an intensity per atom I(Q) (neutrons; X-rays with f(Q) for b):
//
//   S(Q) = [I(Q)/α − ⟨b_tot²⟩] / ⟨b⟩² + 1.
//
// 'absolute': I is already in barn sr⁻¹ atom⁻¹ (α = 1); for X-rays the self term is then
// r_e²⟨f(Q)²⟩ (r_e² = 0.0794 barn), with Compton scattering already removed. 'adhoc' (the
// default): a volume from a single crystal has no absolute scale, and a smooth background
// has often been subtracted, so α is fitted, I ≈ α ⟨b_tot²⟩, over the Q window (each shell
// weighted by Q²ΔQ), and a polynomial Q·P_n(Q) is fitted to F(Q) and subtracted (PDFgetX3
// Eqs. 5–10). Its degree n = r_poly Q_max,inst / π
// confines what it removes to r < r_poly in G(r); a fractional n averages the fits of degree
// ⌊n⌋ and ⌈n⌉ by their distance from n. The scale is then only approximate: refine a scale
// factor when fitting a model.

import { composition } from './scattering.js';

/** Shells needed per coefficient of the ad hoc corrections (see structureFactor()). */
export const MIN_SHELLS_PER_COEFFICIENT = 4;

/** The default Q window: above the shell at the origin, up to where the coverage first drops below `minCoverage`. */
export function qWindow({ edges, coverage, intensity }, { minCoverage = 0.5 } = {}) {
  const n = edges.length - 1, has = (k) => Number.isFinite(intensity[k]) && coverage[k] >= minCoverage;
  let k = 0;
  while (k < n && (edges[k] <= 0 && edges[k + 1] > 0 ? true : !has(k))) k++;
  if (k === n) throw new Error(`No shell above the origin has data over at least ${minCoverage * 100}% of its volume.`);
  const qmin = edges[k];
  while (k < n && has(k)) k++;
  return { qmin, qmax: edges[k] };
}

/**
 * S(Q) and F(Q) from the shells of powderAverage() (`edges`, `intensity`, `sigma`, `coverage`)
 * for the composition `comp` (scattering.js). Options: `mode` 'adhoc' or 'absolute'; `self`
 * 'total' (⟨b_tot²⟩, incoherent included, the default) or 'coherent' (⟨b²⟩, PDFgetN3 Eq. 5);
 * the window `qmin`, `qmax` (default qWindow()); `qmaxinst` (default qmax) and `rpoly` (Å,
 * default 0.9; 0 for no polynomial) of the ad hoc correction. Shells whose centre lies in the
 * window are used.
 */
export function structureFactor(iq, comp, { mode = 'adhoc', self = 'total', qmin = null, qmax = null, qmaxinst = null, rpoly = 0.9, minCoverage = 0.5, scaleDegree = 0 } = {}) {
  if (mode !== 'adhoc' && mode !== 'absolute') throw new Error(`Unknown normalization "${mode}".`);
  if (qmin == null || qmax == null) {
    const w = qWindow(iq, { minCoverage });
    qmin ??= w.qmin;
    qmax ??= w.qmax;
  }
  if (!(qmax > qmin)) throw new Error(`Q max (${qmax}) must be above Q min (${qmin}).`);
  const { edges, intensity } = iq, sigma = iq.sigma ?? null;
  const keep = [];
  for (let k = 0; k < edges.length - 1; k++) {
    const c = (edges[k] + edges[k + 1]) / 2;
    if (c >= qmin && c <= qmax && Number.isFinite(intensity[k])) keep.push(k);
  }
  if (keep.length < 3) throw new Error(`Only ${keep.length} shells with data lie between ${qmin} and ${qmax} Å⁻¹.`);
  const gaps = windowGaps(edges, keep);
  const n = keep.length, q = new Float64Array(n), width = new Float64Array(n), I = new Float64Array(n), dI = new Float64Array(n);
  keep.forEach((k, i) => {
    q[i] = (edges[k] + edges[k + 1]) / 2;
    width[i] = edges[k + 1] - edges[k];
    I[i] = intensity[k];
    dI[i] = sigma ? sigma[k] : NaN;
  });
  // ⟨b⟩² and the self term per shell, in barn (X-rays: electrons² × r_e²).
  const xray = comp.radiation === 'xray', selfOf = self === 'coherent' ? 'b2Avg' : 'bTot2';
  if (self !== 'total' && self !== 'coherent') throw new Error(`Unknown self term "${self}".`);
  const norm = new Float64Array(n), level = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = xray ? comp.at(q[i]) : comp;
    norm[i] = a.bAvg2 * comp.unitFm2 / 100;
    level[i] = (xray ? a.b2Avg : a[selfOf]) * comp.unitFm2 / 100;
  }
  // α: the least-squares fit of α·level to I (absolute: 1), each shell weighted by its
  // reciprocal volume Q²ΔQ, so that each voxel counts once. With equal weights per shell, the
  // stretch below the first Bragg peak, where S − 1 ≈ −1, pulled α low: 0.84–0.90 on a Ni crystal,
  // and the G(r) peaks 10–18% high. Weighted by Q², the bias is set by the density sum rule
  // ∫Q²[S(Q) − 1]dQ = −2π²ρ₀, about −6π²ρ₀/Q_max³ (under 1% for Ni to 8.7 Å⁻¹).
  // The ad hoc corrections fit coefficients that take the shape of F(Q), not only its scale:
  // the polynomial ⌈n⌉ + 1, and α(Q) of degree k its k terms beyond the constant α. Each takes
  // a degree of freedom from the signal, so at least MIN_SHELLS_PER_COEFFICIENT shells are asked
  // for each: otherwise they can absorb the whole signal (three shells and a degree of 5.8 leave
  // F(Q) = 0).
  if (mode === 'adhoc') {
    const poly = rpoly > 0 ? Math.ceil(rpoly * (qmaxinst ?? qmax) / Math.PI) + 1 : 0, smooth = scaleDegree > 0 ? scaleDegree : 0;
    if (poly + smooth > 0 && n < MIN_SHELLS_PER_COEFFICIENT * (poly + smooth)) {
      throw new Error(`The ad hoc correction fits ${poly + smooth} shape coefficients (r_poly ${rpoly} Å gives a polynomial of degree ${(rpoly * (qmaxinst ?? qmax) / Math.PI).toFixed(1)}${scaleDegree > 0 ? `, α(Q) degree ${scaleDegree}` : ''}) to ${n} shells; at least ${MIN_SHELLS_PER_COEFFICIENT * (poly + smooth)} are needed. Use a wider Q window, narrower shells, a smaller r_poly or α(Q) degree.`);
    }
  }
  let alpha = 1;
  const scale = new Float64Array(n).fill(1);
  if (mode === 'adhoc') {
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) {
      const w = q[i] * q[i] * width[i];
      num += w * I[i] * level[i];
      den += w * level[i] * level[i];
    }
    alpha = num / den;
    if (!(alpha > 0)) throw new Error('The intensity in the Q window is not positive on average, so it cannot be scaled to S(Q).');
    scale.fill(alpha);
    if (scaleDegree > 0) {
      // α(Q) = exp P_k(Q), P_k of degree scaleDegree, for a slowly varying multiplicative error
      // (normalisation, absorption, efficiency) that one α cannot take. Start from the fit of
      // ln(I/level), then refine by Gauss–Newton on the relative residual I/(α·level) − 1, so that
      // S(Q) − 1 averages to 0 along every polynomial of degree k (ln I alone is biased where the
      // oscillations are large: the mean of ln(1 + x) is not 0).
      const y = Float64Array.from(I, (x, i) => Math.log(x / level[i]));
      if (!y.every(Number.isFinite)) throw new Error('A smooth scale needs I(Q) above 0 in every shell of the Q window.');
      const P = polyBasisFit(q, y, scaleDegree, q[n - 1], false);
      const rel = new Float64Array(n);
      for (let it = 0; it < 30; it++) {
        for (let i = 0; i < n; i++) rel[i] = I[i] / (level[i] * Math.exp(P[i])) - 1;
        const step = polyBasisFit(q, rel, scaleDegree, q[n - 1], false);
        let change = 0;
        for (let i = 0; i < n; i++) { P[i] += step[i]; change = Math.max(change, Math.abs(step[i])); }
        if (change < 1e-10) break;
      }
      for (let i = 0; i < n; i++) scale[i] = Math.exp(P[i]);
    }
  }
  const S = new Float64Array(n), dS = new Float64Array(n), F = new Float64Array(n), dF = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    S[i] = (I[i] / scale[i] - level[i]) / norm[i] + 1;
    dS[i] = dI[i] / (scale[i] * norm[i]);
    F[i] = q[i] * (S[i] - 1);
    dF[i] = q[i] * dS[i];
  }
  let polynomial = null;
  if (mode === 'adhoc' && rpoly > 0) {
    const top = qmaxinst ?? qmax, degree = rpoly * top / Math.PI;
    const lo = Math.floor(degree), hi = Math.ceil(degree), t = degree - lo;
    const fit = polyFit(q, F, lo, top);
    const fit2 = hi === lo ? fit : polyFit(q, F, hi, top);
    for (let i = 0; i < n; i++) {
      F[i] -= (1 - t) * fit[i] + t * fit2[i];
      S[i] = 1 + F[i] / q[i];
    }
    polynomial = { degree, rpoly, qmaxinst: top };
  }
  return {
    spikes: spikeCheck(iq, keep, q),
    // Shells without data between the window's first and last: [Q from, Q to, shells].
    gaps, gapNote: gapNote(gaps),
    // The index of each value's shell in iq's shells (shells without data are left out).
    shells: Int32Array.from(keep),
    q, width, S, dS, F, dF, intensity: I, alpha, scale: mode === 'adhoc' && scaleDegree > 0 ? scale : null, scaleDegree: mode === 'adhoc' ? scaleDegree : 0, mode, self, qmin, qmax, polynomial, radiation: comp.radiation,
    coefficients: xray ? null : { bAvg2: comp.bAvg2, b2Avg: comp.b2Avg, bTot2: comp.bTot2, laue: comp.laue, laueCoherent: comp.laueCoherent },
  };
}

/** The runs of shells without data between the first and the last of `keep`: [[Q from, Q to, shells]]. */
function windowGaps(edges, keep) {
  const gaps = [];
  for (let i = 1; i < keep.length; i++) {
    if (keep[i] > keep[i - 1] + 1) gaps.push([edges[keep[i - 1] + 1], edges[keep[i]], keep[i] - keep[i - 1] - 1]);
  }
  return gaps;
}

// A shell without data inside the window is left out of the sum for G(r), as the Q beyond the
// window's ends is: F(Q) counts as 0 there. Interpolating F across the gap would invent the
// Bragg peaks it may hold. Either way G(r) changes (three shells: 2.4% of the largest G in the
// second review of #20), so the gaps are named.
function gapNote(gaps) {
  if (!gaps.length) return null;
  const count = gaps.reduce((s, g) => s + g[2], 0);
  const list = gaps.slice(0, 6).map(([lo, hi]) => `${lo.toFixed(2)}–${hi.toFixed(2)}`).join(', ') + (gaps.length > 6 ? ' …' : '');
  return `${count} shell${count === 1 ? '' : 's'} inside the Q window ha${count === 1 ? 's' : 've'} no data (|Q| ${list} Å⁻¹): they count as F(Q) = 0 in G(r), like the Q beyond the window, which adds ripples. Narrow the window to avoid them, or measure or unmask the gap.`;
}

/** The least-squares fit of Q·P_d(Q) to F at q (shifted Legendre basis on [0, top]; Gram–Schmidt twice). */
function polyFit(q, F, d, top) {
  return polyBasisFit(q, F, d, top, true);
}

/** The least-squares fit of P_d(Q), times Q if `timesQ`, to y at q. */
function polyBasisFit(q, F, d, top, timesQ) {
  const n = q.length, basis = [];
  for (let k = 0; k <= d; k++) {
    const v = new Float64Array(n);
    for (let i = 0; i < n; i++) v[i] = (timesQ ? q[i] : 1) * legendre(k, 2 * q[i] / top - 1);
    for (let pass = 0; pass < 2; pass++) {
      for (const u of basis) {
        let dot = 0;
        for (let i = 0; i < n; i++) dot += u[i] * v[i];
        for (let i = 0; i < n; i++) v[i] -= dot * u[i];
      }
    }
    let len = 0;
    for (let i = 0; i < n; i++) len += v[i] * v[i];
    len = Math.sqrt(len);
    if (!(len > 1e-12)) break;
    for (let i = 0; i < n; i++) v[i] /= len;
    basis.push(v);
  }
  const out = new Float64Array(n);
  for (const u of basis) {
    let dot = 0;
    for (let i = 0; i < n; i++) dot += u[i] * F[i];
    for (let i = 0; i < n; i++) out[i] += dot * u[i];
  }
  return out;
}

function legendre(k, x) {
  let p0 = 1, p1 = x;
  if (k === 0) return 1;
  for (let m = 1; m < k; m++) [p0, p1] = [p1, ((2 * m + 1) * x * p1 - m * p0) / (m + 1)];
  return p1;
}

/**
 * G(r) = (2/π) Σ_k F_k M(Q_k) sin(Q_k r) ΔQ_k over the shells of `sq` (q, width, F, dF),
 * on r = rmin, rmin + rstep, … ≤ rmax. The midpoint rule is the right one for shell
 * averages: a shell's mean already averages F over its width, which damps G(r) by about
 * sinc(ΔQ r / 2), as binning does. M is 1, or with `lorch` sin(πQ/Q_max)/(πQ/Q_max), Q_max
 * the top edge of the last shell. σ_G propagates σ_F as independent (shells that share
 * split voxels are slightly correlated).
 */
export function transform(sq, { rmin = 0.01, rmax = 30, rstep = 0.01, lorch = false } = {}) {
  if (!(rstep > 0) || !(rmax >= rmin) || !(rmin >= 0)) throw new Error('Give 0 ≤ r min ≤ r max and an r step above 0.');
  const count = Math.floor((rmax - rmin) / rstep + 1e-9) + 1;
  if (count > 200000) throw new Error('The r grid has more than 200000 points; use a larger r step.');
  const use = [];
  for (let k = 0; k < sq.q.length; k++) if (Number.isFinite(sq.F[k])) use.push(k);
  const top = use.length ? sq.q[use[use.length - 1]] + sq.width[use[use.length - 1]] / 2 : 0;
  const c = new Float64Array(use.length), e = new Float64Array(use.length), Q = new Float64Array(use.length);
  let errors = !!sq.dF;
  use.forEach((k, i) => {
    const x = Math.PI * sq.q[k] / top, m = lorch ? Math.sin(x) / x : 1;
    Q[i] = sq.q[k];
    c[i] = (2 / Math.PI) * sq.F[k] * m * sq.width[k];
    e[i] = errors ? (2 / Math.PI) * sq.dF[k] * m * sq.width[k] : 0;
    if (errors && !Number.isFinite(e[i])) errors = false;
  });
  const r = new Float64Array(count), G = new Float64Array(count), dG = new Float64Array(count);
  for (let j = 0; j < count; j++) {
    const x = rmin + j * rstep;
    let g = 0, v = 0;
    for (let i = 0; i < Q.length; i++) {
      const s = Math.sin(Q[i] * x);
      g += c[i] * s;
      v += (e[i] * s) ** 2;
    }
    r[j] = x;
    G[j] = g;
    dG[j] = errors ? Math.sqrt(v) : NaN;
  }
  return { r, G, dG, qmin: use.length ? sq.q[use[0]] - sq.width[use[0]] / 2 : NaN, qmax: top, lorch };
}

/**
 * The other real-space functions from G(r), with ρ₀ (atoms Å⁻³) and ⟨b⟩² (fm²; for X-rays
 * r_e²⟨f(0)⟩², composition()'s bAvg2 × unitFm2; G_K, D and T in barn as Keen's): g = 1 + G/(4πρ₀r), G_K = ⟨b⟩²(g − 1), D = ⟨b⟩²G, T = D + 4πρ₀r⟨b⟩²,
 * R = rG + 4πρ₀r².
 */
export function convert(r, G, { rho0, bAvg2 }) {
  const n = r.length, b2 = bAvg2 / 100, k = 4 * Math.PI * rho0;
  const g = new Float64Array(n), GK = new Float64Array(n), D = new Float64Array(n), T = new Float64Array(n), R = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    g[i] = r[i] > 0 ? G[i] / (k * r[i]) + 1 : NaN;
    GK[i] = b2 * (g[i] - 1);
    D[i] = b2 * G[i];
    T[i] = b2 * (G[i] + k * r[i]);
    R[i] = r[i] * G[i] + k * r[i] * r[i];
  }
  return { g, GK, D, T, R };
}

/**
 * Below the first peak G(r) = −4πρ₀r. The slope of G through the origin over [rmin, rmax],
 * divided by −4πρ₀: 1 for a correctly scaled G(r), whatever the ad hoc scale says.
 */
export function densityCheck(r, G, rho0, { rmin, rmax }) {
  let num = 0, den = 0;
  for (let i = 0; i < r.length; i++) if (r[i] >= rmin && r[i] <= rmax) { num += G[i] * r[i]; den += r[i] * r[i]; }
  const slope = den > 0 ? num / den : NaN;
  return { slope, expected: -4 * Math.PI * rho0, ratio: slope / (-4 * Math.PI * rho0), rmin, rmax };
}

/** The volume of a cell { a, b, c, alpha, beta, gamma } (Å, degrees) in Å³. */
export function cellVolume({ a, b, c, alpha, beta, gamma }) {
  const [ca, cb, cg] = [alpha, beta, gamma].map((x) => Math.cos(x * Math.PI / 180));
  return a * b * c * Math.sqrt(Math.max(0, 1 - ca * ca - cb * cb - cg * cg + 2 * ca * cb * cg));
}

/**
 * The whole reduction from I(Q) (powderAverage()'s shells) for one set of `settings`:
 * { formula, z, radiation, rho0 (atoms Å⁻³; default from the cell), mode, self, qmin, qmax,
 * rpoly, lorch, rmin, rmax, rstep, minCoverage }, with `lattice` the file's cell (or null).
 * Returns { comp, rho0, sq (structureFactor()), gr (transform()), check (densityCheck() below
 * the first peak, or null) }. Throws an Error that says what is missing.
 */
export function reducePowder(iq, settings, lattice) {
  const s = { z: 1, radiation: 'neutron', mode: 'adhoc', self: 'total', rpoly: 0.9, lorch: false, rmin: 0.01, rmax: 30, rstep: 0.01, minCoverage: 0.5, ...settings };
  if (!s.formula) throw new Error('Give the composition (a formula per formula unit, and Z) to compute S(Q).');
  const comp = composition(s.formula, { radiation: s.radiation, z: s.z });
  const rho0 = s.rho0 ?? (lattice ? comp.atomsPerCell / cellVolume(lattice) : null);
  const sq = structureFactor(iq, comp, { mode: s.mode, self: s.self, qmin: s.qmin ?? null, qmax: s.qmax ?? null, rpoly: s.rpoly, minCoverage: s.minCoverage, scaleDegree: s.scaleDegree ?? 0 });
  const gr = transform(sq, { rmin: s.rmin, rmax: s.rmax, rstep: s.rstep, lorch: s.lorch });
  let check = null;
  if (rho0 > 0) {
    // Below the first peak: from rpoly (or 0.5 Å) to 90% of where G first turns positive.
    const lo = Math.max(s.rpoly || 0, 0.5);
    let first = gr.r.findIndex((r, i) => r > lo && gr.G[i] > 0);
    if (first > 0 && gr.r[first] * 0.9 > lo + 0.1) check = densityCheck(gr.r, gr.G, rho0, { rmin: lo, rmax: 0.9 * gr.r[first] });
  }
  return { comp, rho0, sq, gr, check, settings: s, rho0Note: rho0Note(rho0, lattice) };
}

/**
 * A warning when ρ₀ is outside 0.02–0.2 atoms Å⁻³, where nearly all solids lie: most often Z
 * does not match the file's cell, which may be a supercell of the structure's.
 */
export function rho0Note(rho0, lattice) {
  if (!(rho0 > 0) || (rho0 >= 0.02 && rho0 <= 0.2)) return null;
  const cell = lattice ? ` (a ${lattice.a.toFixed(3)}, b ${lattice.b.toFixed(3)}, c ${lattice.c.toFixed(3)} Å)` : '';
  return `ρ₀ = ${rho0.toPrecision(3)} Å⁻³ is ${rho0 < 0.02 ? 'low' : 'high'} for a solid: check that the composition × Z is the content of the file's cell${cell}, which may be a supercell of the structure's.`;
}

const FN_TEXT = {
  sq: 'S(Q) = [I/alpha - <b_tot^2>]/<b>^2 + 1',
  fq: 'F(Q) = Q[S(Q) - 1]',
  gr: 'G(r) = 4*pi*r*[rho(r) - rho0] = (2/pi) Int F(Q) M(Q) sin(Qr) dQ',
  g: 'g(r) = 1 + G(r)/(4*pi*rho0*r)',
  GK: 'G_K(r) = <b>^2 [g(r) - 1], barn (Keen; X-rays <b>^2 = r_e^2 <f(0)>^2)',
  D: 'D(r) = <b>^2 G(r), barn/A^2 (Keen; X-rays <b>^2 = r_e^2 <f(0)>^2)',
  T: 'T(r) = D(r) + 4*pi*rho0*r*<b>^2, barn/A^2 (Keen; X-rays <b>^2 = r_e^2 <f(0)>^2)',
};

/** The commented header lines of a file of `fn` ('sq', 'fq', 'gr', 'g', 'GK', 'D' or 'T') from reducePowder()'s `red`. */
export function pdfHeader(red, fn) {
  const s = red.settings, c = red.comp, sq = red.sq;
  const num = (x) => (Number.isFinite(x) ? String(Number(x.toPrecision(7))) : 'nan');
  const real = !['sq', 'fq'].includes(fn);
  return [
    `# ${FN_TEXT[fn]} (Keen 2001; Peterson et al. 2021)`,
    `# composition ${s.formula}, Z = ${s.z}, ${c.radiation === 'xray' ? 'X-rays, f(Q) of Waasmaier & Kirfel (1995)' : 'neutrons, b of NIST (Sears 1992)'}`,
    `# <b>^2 = ${num(c.bAvg2)}, <b^2> = ${num(c.b2Avg)}${c.radiation === 'xray' ? ' (e^2, Q = 0)' : `, <b_tot^2> = ${num(c.bTot2)} fm^2, Laue term ${num(c.laue)}`}; self term ${c.radiation === 'xray' ? '<f(Q)^2>' : sq.self === 'coherent' ? '<b^2>' : '<b_tot^2>'}`,
    `# Faber-Ziman weights ${c.weights.map(({ i, j, w }) => `${i}-${j} ${num(w)}`).join(', ')}`,
    `# rho0 = ${red.rho0 ? num(red.rho0) : 'unknown'} atoms/A^3`,
    `# scale: ${sq.mode === 'adhoc' ? `ad hoc as PDFgetX3 (alpha = ${num(sq.alpha)}${sq.scaleDegree ? `; smooth alpha(Q) = exp P_${sq.scaleDegree}(Q), from ${num(sq.scale[0])} to ${num(sq.scale[sq.scale.length - 1])}` : ''}${sq.polynomial ? `, polynomial degree ${num(sq.polynomial.degree)}, rpoly = ${sq.polynomial.rpoly} A, qmaxinst = ${num(sq.polynomial.qmaxinst)}` : ', no polynomial'}); not absolute: refine a scale factor` : `absolute, the volume in barn/sr/atom${c.radiation === 'xray' ? ' (X-rays: r_e^2 f^2 per atom, r_e^2 = 0.0794 barn, Compton removed)' : ''}`}`,
    `# qmin = ${num(sq.qmin)}, qmax = ${num(sq.qmax)} 1/A${real ? `; ${s.lorch ? 'Lorch modification' : 'no modification function'}; r from ${s.rmin} to ${s.rmax} step ${s.rstep} A` : ''}`,
    ...(sq.spikes?.warning ? [`# WARNING: ${sq.spikes.warning} (median single-voxel share ${num(sq.spikes.medianShare)})`] : []),
    ...(sq.spikes?.note ? [`# note: ${sq.spikes.note}`] : []),
    ...(sq.gapNote ? [`# note: ${sq.gapNote}`] : []),
    ...(red.check ? [`# density check: slope of G(r) / (-4*pi*rho0) = ${num(red.check.ratio)} over ${num(red.check.rmin)}-${num(red.check.rmax)} A`] : []),
  ];
}

/** One function of `red` as columns: { x, y, dy, names }. */
export function pdfColumns(red, fn) {
  const { sq, gr } = red;
  if (fn === 'sq') return { x: sq.q, y: sq.S, dy: sq.dS, names: ['Q', 'S', 'dS'] };
  if (fn === 'fq') return { x: sq.q, y: sq.F, dy: sq.dF, names: ['Q', 'F', 'dF'] };
  if (fn === 'gr') return { x: gr.r, y: gr.G, dy: gr.dG, names: ['r', 'G', 'dG'] };
  if (!(red.rho0 > 0)) throw new Error(`${fn} needs the number density ρ₀.`);
  // ⟨b⟩² in fm²: for X-rays r_e²⟨f(0)⟩².
  const bAvg2 = red.comp.bAvg2 * (red.comp.unitFm2 ?? 1);
  const c = convert(gr.r, gr.G, { rho0: red.rho0, bAvg2 });
  // σ scales with G: g by 1/(4πρ₀r), D and T by ⟨b⟩², G_K by ⟨b⟩²/(4πρ₀r).
  const scale = (f) => Float64Array.from(gr.dG, (e, i) => e * f(gr.r[i]));
  const b2 = bAvg2 / 100, k = 4 * Math.PI * red.rho0;
  if (fn === 'g') return { x: gr.r, y: c.g, dy: scale((r) => 1 / (k * r)), names: ['r', 'g', 'dg'] };
  if (fn === 'GK') return { x: gr.r, y: c.GK, dy: scale((r) => b2 / (k * r)), names: ['r', 'G_K', 'dG_K'] };
  if (fn === 'D') return { x: gr.r, y: c.D, dy: scale(() => b2), names: ['r', 'D', 'dD'] };
  if (fn === 'T') return { x: gr.r, y: c.T, dy: scale(() => b2), names: ['r', 'T', 'dT'] };
  throw new Error(`Unknown function "${fn}".`);
}

// The spike guard. A shell mean is a volume-weighted mean, so one voxel far above the others
// (a reduction's normalisation blown up where the coverage ends) can carry most of a shell and
// look like a powder ring. powderAverage() reports, per shell, the largest part of its sum that
// one voxel gives (`top`). Measured with 0.02 Å⁻¹ shells, the median of that share over a Q
// window was 0.003–0.018 in clean volumes (synthetic, the examples, and a TOPAZ volume with its
// coverage edge and symmetry outliers masked), and 0.10–0.12 in two TOPAZ volumes without the
// mask, where 0.006% of the voxels carried 45% of the summed intensity. The warning is set
// between them, at 0.04.
export const SPIKE_MEDIAN_SHARE = 0.04;
// Shells where one voxel gives more than a quarter of the sum are listed: in the masked
// volumes none, after the edge mask alone a few (single interior spikes the outlier cut removes).
export const SPIKE_SHELL_SHARE = 0.25;
// A shell warns on its own when one voxel gives over SPIKE_ISOLATED_SHARE of it and stands
// SPIKE_ISOLATION times above its brightest measured neighbour. Measured: a sharp Bragg peak on a
// 6-fold axis (00l, masked TOPAZ volume) 5.1; the hot voxels of two unmasked volumes, median 209
// and 529 (up to 6×10⁵). Hot voxels that come in clusters stand lower (down to 0.3) and are left
// to the median rule. The share is low because an isolated voxel 1000× its neighbours gives only
// a fifth to a quarter of a shell of a few thousand voxels, yet raises it by a third.
export const SPIKE_ISOLATION = 20;
export const SPIKE_ISOLATED_SHARE = 0.05;

/** The spike guard over the shells `keep` of `iq` (centres `q`): { medianShare, shells, warning }. */
export function spikeCheck(iq, keep, q) {
  if (!iq.top) return { medianShare: NaN, shells: [], warning: null, note: null };
  const shares = [], shells = [], isolated = [];
  keep.forEach((k, i) => {
    const t = iq.top[k];
    if (!Number.isFinite(t)) return;
    shares.push(t);
    if (t > SPIKE_SHELL_SHARE) shells.push([q[i], t]);
    if (t > SPIKE_ISOLATED_SHARE && iq.isolation?.[k] >= SPIKE_ISOLATION) isolated.push([q[i], t, iq.isolation[k]]);
  });
  shares.sort((a, b) => a - b);
  const h = shares.length >> 1, medianShare = !shares.length ? NaN : shares.length % 2 ? shares[h] : (shares[h - 1] + shares[h]) / 2;
  const fix = 'Mask the coverage-edge voxels and the symmetry outliers (the mask\'s edge erosion 1–2 and outlier cut, build_mask edge_radius and outlier_k) before S(Q).';
  const list = (rows) => rows.slice(0, 6).map(([x]) => x.toFixed(2)).join(', ') + (rows.length > 6 ? ' …' : '');
  const warning = medianShare > SPIKE_MEDIAN_SHARE
    ? `In half the shells one voxel gives over ${Math.round(medianShare * 100)}% of the shell's intensity (clean volumes: under 2%): isolated hot voxels, most often at the edge of the measured region, dominate I(Q) and look like powder rings. ${fix}`
    : isolated.length
      ? `In ${isolated.length} shell${isolated.length === 1 ? '' : 's'} (|Q| ${list(isolated)} Å⁻¹) one voxel gives over ${Math.round(SPIKE_ISOLATED_SHARE * 100)}% of the intensity (up to ${Math.round(Math.max(...isolated.map((r) => r[1])) * 100)}%) and stands at least ${SPIKE_ISOLATION} times above its brightest neighbour (up to ${Number(Math.max(...isolated.map((r) => r[2])).toPrecision(2))}×): a hot voxel, unless a Bragg peak there is narrower than a voxel. ${fix}`
      : null;
  // Not a warning: a sharp Bragg peak of low multiplicity, such as 00l on a 6-fold axis, can
  // fill most of a narrow shell. Listed so that a remaining hot voxel can be told apart.
  const note = shells.length
    ? `In ${shells.length} shell${shells.length === 1 ? '' : 's'} (|Q| ${shells.slice(0, 6).map(([x]) => x.toFixed(2)).join(', ')}${shells.length > 6 ? ' …' : ''} Å⁻¹) one voxel gives over a quarter of the intensity: a sharp Bragg peak, or a hot voxel the mask's outlier cut would remove.`
    : null;
  return { medianShare, shells, warning, note };
}

/** The spike guard on I(Q) alone (no composition needed), over its default Q window (qWindow()). */
export function iqSpikes(iq) {
  let w;
  try {
    w = qWindow(iq);
  } catch {
    return { medianShare: NaN, shells: [], warning: null, note: null };
  }
  const keep = [], q = [];
  for (let k = 0; k < iq.edges.length - 1; k++) {
    const c = (iq.edges[k] + iq.edges[k + 1]) / 2;
    if (c >= w.qmin && c <= w.qmax) { keep.push(k); q.push(c); }
  }
  return spikeCheck(iq, keep, q);
}

/**
 * The I(Q) view's caption flag for the spike guard over every dataset `sets` ([letter, I(Q)]):
 * null when none warns, else { label, title } naming the datasets that do (when there are several).
 */
export function spikeCaption(sets) {
  const warn = sets.map(([k, data]) => [k, data && iqSpikes(data).warning]).filter(([, w]) => w);
  if (!warn.length) return null;
  const several = sets.length > 1;
  return {
    label: `⚠ hot voxels${several ? ` in ${warn.map(([k]) => k).join(', ')}` : ''}`,
    title: warn.map(([k, w]) => (several ? `${k}: ${w}` : w)).join('\n\n'),
  };
}

// ---------------------------------------------------------------- curves and files for the I(Q) view

/** What each function of the view is: its axis titles, file extension and columns. */
export const FUNCTIONS = {
  sq: { label: 'S(Q)', x: 'Q (Å⁻¹)', y: 'S(Q)', ext: 'sq', columns: ['Q', 'S', 'dS'] },
  fq: { label: 'F(Q)', x: 'Q (Å⁻¹)', y: 'F(Q) = Q[S(Q) − 1] (Å⁻¹)', ext: 'fq', columns: ['Q', 'F', 'dF'] },
  gr: { label: 'G(r)', x: 'r (Å)', y: 'G(r) (Å⁻²)', ext: 'gr', columns: ['r', 'G', 'dG'] },
};

/** A curve for the plot: shells (or r bins) as edges, values, σ, coverage and a count per bin. */
export function pdfSeries(fn, red, data) {
  if (fn === 'gr') {
    const { r, G, dG } = red.gr, h = red.settings.rstep / 2;
    const edges = new Float64Array(r.length + 1);
    r.forEach((x, i) => { edges[i] = x - h; });
    edges[r.length] = r[r.length - 1] + h;
    return { ...data, edges, intensity: G, sigma: dG, coverage: null, voxels: new Float64Array(r.length).fill(1), reduction: red };
  }
  // The window's shells on the dataset's own edges, each value on its own shell and NaN on
  // shells without data, so every dataset reduced on the same window has the same bins.
  const sq = red.sq, e = data.edges, lo = [], value = fn === 'sq' ? sq.S : sq.F, err = fn === 'sq' ? sq.dS : sq.dF;
  for (let k = 0; k < e.length - 1; k++) {
    const c = (e[k] + e[k + 1]) / 2;
    if (c >= sq.qmin && c <= sq.qmax) lo.push(k);
  }
  const k0 = lo[0], n = lo.length;
  const intensity = new Float64Array(n).fill(NaN), sigma = new Float64Array(n).fill(NaN);
  sq.shells.forEach((k, i) => {
    if (k >= k0 && k < k0 + n) { intensity[k - k0] = value[i]; sigma[k - k0] = err[i]; }
  });
  return {
    ...data, edges: Float64Array.from(e.slice(k0, k0 + n + 1)), intensity, sigma, coverage: data.coverage.slice(k0, k0 + n),
    voxels: data.voxels ? data.voxels.slice(k0, k0 + n) : new Float64Array(n).fill(1), reduction: red,
  };
}

export function pdfText(fn, sets, header) {
  const f = FUNCTIONS[fn], red = sets[0][2].reduction, both = sets.length > 1;
  const num = (x) => (Number.isFinite(x) ? String(Number(x.toPrecision(7))) : 'nan');
  const lines = [
    ...header,
    ...pdfHeader(red, fn),
    `# ${both ? [f.columns[0], ...sets.flatMap(([k]) => [`${f.columns[1]}_${k}`, `${f.columns[2]}_${k}`])].join(' ') : f.columns.join(' ')}`,
  ];
  // One row per Q (or r) that any dataset has a value at; each dataset's value at that Q, or nan.
  const key = (x) => x.toPrecision(10), rows = new Map();
  sets.forEach(([, , d], j) => {
    for (let b = 0; b < d.intensity.length; b++) {
      if (!Number.isFinite(d.intensity[b])) continue;
      const x = (d.edges[b] + d.edges[b + 1]) / 2, k = key(x);
      if (!rows.has(k)) rows.set(k, { x, v: sets.map(() => [NaN, NaN]) });
      rows.get(k).v[j] = [d.intensity[b], d.sigma[b]];
    }
  });
  for (const { x, v } of [...rows.values()].sort((a, c) => a.x - c.x)) lines.push([num(x), ...v.flatMap(([y, e]) => [num(y), num(e)])].join(' '));
  return `${lines.join('\n')}\n`;
}

