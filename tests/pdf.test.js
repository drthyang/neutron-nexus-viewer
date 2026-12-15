import assert from 'node:assert/strict';
import test from 'node:test';

import { parseBasis } from '../js/nexus.js';
import { convert, densityCheck, qWindow, spikeCheck, structureFactor, transform } from '../js/pdf.js';
import { powderAverage, powderPlan } from '../js/powder.js';
import { composition } from '../js/scattering.js';
import { IDENTITY_MAP } from '../js/slab.js';

const gauss = (x, s) => Math.exp(-x * x / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI));
const maxAbs = (a) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
// Shells of width dq from q0 to q1, as powderAverage() returns them.
function shells(q0, q1, dq, f) {
  const n = Math.round((q1 - q0) / dq), edges = Float64Array.from({ length: n + 1 }, (_, i) => q0 + i * dq);
  const q = Float64Array.from({ length: n }, (_, i) => (edges[i] + edges[i + 1]) / 2);
  return { edges, q, width: new Float64Array(n).fill(dq), values: q.map(f) };
}

// A pair at d with Gaussian width σ and weight A: F(Q) = (A/d) e^{−σ²Q²/2} sin(Qd), whose sine
// transform over 0 < Q < ∞ is exactly G(r) = (A/d)[N(r − d; σ) − N(r + d; σ)].
const pair = { A: 3, d: 2.5, s: 0.12 };
const pairF = (q) => (pair.A / pair.d) * Math.exp(-pair.s * pair.s * q * q / 2) * Math.sin(q * pair.d);
const pairG = (r) => (pair.A / pair.d) * (gauss(r - pair.d, pair.s) - gauss(r + pair.d, pair.s));

test('the sine transform of an analytic pair is exact', () => {
  const s = shells(0, 80, 0.002, pairF);
  const out = transform({ q: s.q, width: s.width, F: s.values }, { rmin: 0.01, rmax: 8, rstep: 0.01 });
  const err = maxAbs(out.r.map((r, i) => out.G[i] - pairG(r)));
  assert.ok(err < 1e-5 * maxAbs(out.G), `max error ${err}`);
  assert.equal(out.r.length, 800);
  close(out.r[0], 0.01, 1e-12, 'r0');
});

test('a finite Q window and the Lorch function match a direct quadrature', () => {
  const qmax = 12, s = shells(0.5, qmax, 0.01, pairF);
  for (const lorch of [false, true]) {
    const out = transform({ q: s.q, width: s.width, F: s.values }, { rmin: 0.5, rmax: 6, rstep: 0.05, lorch });
    // Simpson's rule on a 40× finer grid over the same window [0.5, 12].
    const n = 4600, h = (qmax - 0.5) / n;
    const ref = out.r.map((r) => {
      let sum = 0;
      for (let k = 0; k <= n; k++) {
        const q = 0.5 + k * h, m = lorch ? Math.sin(Math.PI * q / qmax) / (Math.PI * q / qmax) : 1;
        sum += (k === 0 || k === n ? 1 : k % 2 ? 4 : 2) * pairF(q) * m * Math.sin(q * r);
      }
      return (2 / Math.PI) * sum * h / 3;
    });
    const err = maxAbs(out.G.map((g, i) => g - ref[i]));
    assert.ok(err < 2e-4 * maxAbs(ref), `${lorch ? 'Lorch' : 'step'}: max error ${err}`);
  }
});

test('σ of G(r) is propagated from σ of F(Q)', () => {
  const s = shells(1, 3, 0.5, () => 1);
  const out = transform({ q: s.q, width: s.width, F: s.values, dF: new Float64Array(4).fill(0.2) }, { rmin: 1, rmax: 1.01, rstep: 0.01 });
  const expect = (2 / Math.PI) * Math.sqrt(s.q.reduce((t, q) => t + (0.2 * Math.sin(q * 1) * 0.5) ** 2, 0));
  close(out.dG[0], expect, 1e-12, 'σ_G(1)');
});

test('conversions follow PyStoG / Peterson et al.: g, G_K, D, T, R', () => {
  const r = Float64Array.of(1, 2, 3), G = Float64Array.of(-0.5, 2, 1), rho0 = 0.07, bAvg2 = 80; // fm²
  const c = convert(r, G, { rho0, bAvg2 });
  r.forEach((x, i) => {
    close(c.g[i], G[i] / (4 * Math.PI * rho0 * x) + 1, 1e-12, 'g');
    close(c.GK[i], (bAvg2 / 100) * G[i] / (4 * Math.PI * rho0 * x), 1e-12, 'G_K (barn)');
    close(c.D[i], (bAvg2 / 100) * G[i], 1e-12, 'D');
    close(c.T[i], (bAvg2 / 100) * (G[i] + 4 * Math.PI * rho0 * x), 1e-12, 'T');
    close(c.R[i], x * G[i] + 4 * Math.PI * rho0 * x * x, 1e-12, 'R');
  });
});

test('the Q window: above the origin shell, up to where coverage first drops below a half', () => {
  const edges = Float64Array.from({ length: 11 }, (_, i) => i * 0.5);
  const coverage = Float64Array.of(1, 1, 0.9, 1, 1, 0.7, 0.4, 0.8, 0.2, 0);
  const intensity = Float64Array.from(coverage, (c) => (c > 0 ? 1 : NaN));
  assert.deepEqual(qWindow({ edges, coverage, intensity }), { qmin: 0.5, qmax: 3 });
  assert.deepEqual(qWindow({ edges, coverage, intensity }, { minCoverage: 0.1 }), { qmin: 0.5, qmax: 4.5 });
});

// ---------------------------------------------------------------- the whole chain on a synthetic crystal

// Rock salt with a = 4 Å: Na at 0, Cl at (½,0,0), U per atom; elastic coherent scattering only
// (Bragg peaks broadened into 3-D Gaussians of width s in Q) plus the self and Debye–Waller terms:
//   I(Q) = ⟨b_tot²⟩ − Σ c_j b_j² e^{−U_j Q²} + Σ_G P(G) g₃(Q − G; s),
//   P(G) = (2π)³/(V N_cell) |F(G)|², F(G) = Σ_cell b_j e^{−U_j G²/2} e^{iG·r_j}.
const A = 4, U = { Na: 0.010, Cl: 0.008 }, S_Q = 0.15;
const comp = composition('NaCl');
const B = { Na: comp.lengths.Na, Cl: comp.lengths.Cl };
const reflections = [];
for (let h = -7; h <= 7; h++) for (let k = -7; k <= 7; k++) for (let l = -7; l <= 7; l++) {
  if ((h & 1) !== (k & 1) || (h & 1) !== (l & 1) || (h === 0 && k === 0 && l === 0)) continue;
  const g = 2 * Math.PI / A, G2 = g * g * (h * h + k * k + l * l);
  const F = 4 * (B.Na * Math.exp(-U.Na * G2 / 2) + (h & 1 ? -1 : 1) * B.Cl * Math.exp(-U.Cl * G2 / 2));
  reflections.push({ G: [g * h, g * k, g * l], norm: Math.sqrt(G2), P: (2 * Math.PI) ** 3 / (A ** 3 * 8) * F * F / 100 }); // barn
}
const smooth = (q2) => comp.bTot2 / 100 - (B.Na ** 2 * Math.exp(-U.Na * q2) + B.Cl ** 2 * Math.exp(-U.Cl * q2)) / 2 / 100;

/** The exact powder average of the model at |Q| = q: each Gaussian averaged over the sphere. */
function powderModel(q) {
  let sum = smooth(q * q);
  for (const { norm, P } of reflections) {
    const x = q * norm / (S_Q * S_Q);
    // (1/4π)∫ g₃ dΩ = e^{−(q−G)²/2s²} (1 − e^{−2x}) / (2x) / ((2π)^{3/2} s³)
    sum += P * Math.exp(-((q - norm) ** 2) / (2 * S_Q * S_Q)) * (1 - Math.exp(-2 * x)) / (2 * x) / ((2 * Math.PI) ** 1.5 * S_Q ** 3);
  }
  return sum;
}

/** The model on an HKL grid of n bins of width w per axis, centred on 0; `scale` and `background(q)` added. */
function crystalVolume(n, w, scale = 1, background = () => 0) {
  const g = 2 * Math.PI / A, c = (i) => (i - (n - 1) / 2) * w, volume = new Float32Array(n ** 3);
  const value = new Float64Array(n ** 3);
  for (let i2 = 0, p = 0; i2 < n; i2++) for (let i1 = 0; i1 < n; i1++) for (let i0 = 0; i0 < n; i0++, p++) {
    value[p] = smooth(g * g * (c(i0) ** 2 + c(i1) ** 2 + c(i2) ** 2));
  }
  const reach = Math.ceil(4.5 * S_Q / (g * w)), norm3 = 1 / ((2 * Math.PI) ** 1.5 * S_Q ** 3);
  for (const { G, P } of reflections) {
    const centre = G.map((x) => Math.round(x / (g * w) + (n - 1) / 2));
    for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (let d = -reach; d <= reach; d++) {
      const i = [centre[0] + a, centre[1] + b, centre[2] + d];
      if (i.some((x) => x < 0 || x >= n)) continue;
      const dq2 = i.reduce((s, x, k) => s + (g * c(x) - G[k]) ** 2, 0);
      value[i[0] + n * (i[1] + n * i[2])] += P * norm3 * Math.exp(-dq2 / (2 * S_Q * S_Q));
    }
  }
  for (let i2 = 0, p = 0; i2 < n; i2++) for (let i1 = 0; i1 < n; i1++) for (let i0 = 0; i0 < n; i0++, p++) {
    const q = g * Math.sqrt(c(i0) ** 2 + c(i1) ** 2 + c(i2) ** 2);
    volume[p] = scale * value[p] + background(q);
  }
  const axis = (letter) => ({
    label: letter, frame: 'HKL', units: 'r.l.u.', basis: parseBasis(`[${[...'HKL'].map((x) => (x === letter ? x : 0))}]`),
    edges: Float64Array.from({ length: n + 1 }, (_, i) => -n * w / 2 + i * w),
  });
  return { volume, shape: [n, n, n], dims: [axis('H'), axis('K'), axis('L')] };
}

const CUBIC = { a: A, b: A, c: A, alpha: 90, beta: 90, gamma: 90 };
const chains = {};
function reduce(scale, background, per = 24) {
  const v = crystalVolume(10 * per + 1, 1 / per, scale, background);
  const plan = powderPlan(v.dims, CUBIC, { bins: [0.05], qmax: 7.8 });
  return powderAverage(v.volume, v.shape, plan, [IDENTITY_MAP], null, null);
}

/** The exact S(Q) of the model, averaged over each shell of `sq` with weight Q². */
function exactS(sq) {
  return sq.q.map((q, i) => {
    const lo = q - sq.width[i] / 2, hi = q + sq.width[i] / 2;
    let num = 0, den = 0;
    for (let k = 0; k < 16; k++) {
      const x = lo + (k + 0.5) * (hi - lo) / 16;
      num += x * x * powderModel(x);
      den += x * x;
    }
    return (num / den * 100 - comp.bTot2) / comp.bAvg2 + 1;
  });
}

// The rock-salt model's G(r) by a direct pair sum, its band-limited form by direct quadrature.
function pairReference({ A, U, B, bAvg2, S_Q, qmin, qmax, r }) {
  const dr = 0.005, rmax = 45, nr = Math.round(rmax / dr);
  const gEnv = new Float64Array(nr + 1);
  const shells = new Map();
  const m = Math.ceil(2 * rmax / A);
  // Sites on the cubic grid of a/2: Na where i+j+k is even, Cl where odd.
  for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (let k = -m; k <= m; k++) {
    const n2 = i * i + j * j + k * k;
    if (!n2 || n2 * (A / 2) ** 2 > rmax * rmax) continue;
    const key = `${n2} ${(i + j + k) & 1}`;
    shells.set(key, (shells.get(key) ?? 0) + 1);
  }
  const gauss = (x, s) => Math.exp(-x * x / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI));
  for (const [key, count] of shells) {
    const [n2, odd] = key.split(' ').map(Number), d = Math.sqrt(n2) * A / 2;
    // Origin Na (fraction ½): neighbour Na if even, Cl if odd; origin Cl likewise.
    for (const origin of ['Na', 'Cl']) {
      const other = odd ? (origin === 'Na' ? 'Cl' : 'Na') : origin;
      const w = 0.5 * count * B[origin] * B[other] / bAvg2, s = Math.sqrt(U[origin] + U[other]);
      const lo = Math.max(1, Math.floor((d - 6 * s) / dr)), hi = Math.min(nr, Math.ceil((d + 6 * s) / dr));
      // A Gaussian-smeared shell at d: (w/d)[N(r − d) − N(r + d)] in G(r).
      for (let p = lo; p <= hi; p++) { const x = p * dr; gEnv[p] += (w / d) * (gauss(x - d, s) - gauss(x + d, s)); }
    }
  }
  // The 3-D Gaussian broadening of the Bragg peaks multiplies the pair function by e^{−s²r²/2}.
  for (let p = 0; p <= nr; p++) gEnv[p] *= Math.exp(-S_Q * S_Q * (p * dr) ** 2 / 2);
  // F(Q) = ∫ G sin(Qr) dr (trapezoid), then G over [qmin, qmax] = (2/π) ∫ F sin(Qr) dQ (Simpson).
  const nq = 2 * Math.ceil((qmax - qmin) / 0.004 / 2), hq = (qmax - qmin) / nq;
  const F = new Float64Array(nq + 1);
  for (let a = 0; a <= nq; a++) {
    const q = qmin + a * hq; let s = 0;
    for (let p = 1; p < nr; p++) s += gEnv[p] * Math.sin(q * p * dr);
    F[a] = s * dr;
  }
  return r.map((x) => {
    let s = 0;
    for (let a = 0; a <= nq; a++) s += (a === 0 || a === nq ? 1 : a % 2 ? 4 : 2) * F[a] * Math.sin((qmin + a * hq) * x);
    return (2 / Math.PI) * s * hq / 3;
  });
}

test('known answer: a synthetic crystal volume reduces to the exact powder S(Q), and to the G(r) of a direct pair sum', () => {
  const window = { qmin: 1, qmax: 7.5 }, opts = { rmin: 0.5, rmax: 10, rstep: 0.01 };
  // The reference never calls transform(): the model's pairs summed in real space, times the
  // real-space envelope of the Gaussian Bragg broadening, sine-transformed to F(Q) and back
  // over the same window by direct quadrature.
  const r = Array.from({ length: 951 }, (_, i) => 0.5 + 0.01 * i);
  const ref = pairReference({ A, U, B, bAvg2: comp.bAvg2, S_Q, qmin: 1, qmax: 7.5, r });
  const errors = [16, 24].map((per) => {
    chains[per] ??= reduce(1, () => 0, per);
    const sq = structureFactor(chains[per], comp, { mode: 'absolute', ...window });
    const ex = exactS(sq);
    // Away from Bragg peaks (the smooth self and Debye–Waller terms) the reduction is exact.
    const flat = sq.q.map((q, i) => (q < 2.2 ? Math.abs(sq.S[i] - ex[i]) : 0));
    assert.ok(maxAbs(flat) < 1e-3, `S(Q) below the first peak: max error ${maxAbs(flat)}`);
    const G = transform(sq, opts);
    assert.equal(G.r.length, r.length);
    return { G, err: maxAbs(Array.from(G.G, (g, i) => g - ref[i])) / maxAbs(ref) };
  });
  // Voxels hold one value each, so a Bragg peak (s = 0.15 Å⁻¹) is sampled on the grid, and shells
  // average F over ΔQ: the error falls as the voxel shrinks (3.3% → 1.2% of the largest G).
  assert.ok(errors[1].err < 0.015, `G(r), 1/24 r.l.u. voxels: max error ${errors[1].err} of the largest G`);
  assert.ok(errors[1].err < 0.6 * errors[0].err, `no convergence: ${errors[0].err} → ${errors[1].err}`);
  // The first neighbours, Na–Cl at a/2 = 2 Å and Na–Na, Cl–Cl at a/√2, where the reference has them.
  const { G } = errors[1].G, at = (y, lo, hi) => {
    let best = -1;
    for (let i = 0; i < r.length; i++) if (r[i] >= lo && r[i] <= hi && (best < 0 || y[i] > y[best])) best = i;
    return r[best];
  };
  for (const [d, what] of [[2, 'Na–Cl'], [A / Math.SQRT2, 'Na–Na, Cl–Cl']]) close(at(G, d - 0.3, d + 0.3), at(ref, d - 0.3, d + 0.3), 0.011, what);
});

test('ad hoc: a smooth background added to I(Q) is removed exactly, whatever the scale', () => {
  chains[24] ??= reduce(1, () => 0);
  const window = { qmin: 1, qmax: 7.5 }, o = { rmin: 0.01, rmax: 10, rstep: 0.01 };
  const plain = structureFactor(reduce(37, () => 0), comp, { mode: 'adhoc', ...window });
  // A background quadratic in Q is within the polynomial's degree (rpoly·Qmax/π = 2.15).
  const raw = structureFactor(reduce(37, (q) => 3 + 0.4 * q - 0.02 * q * q), comp, { mode: 'adhoc', ...window });
  assert.ok(raw.polynomial.degree > 2 && raw.polynomial.degree < 3);
  const a = transform(plain, o).G, b = transform(raw, o).G.map((g) => g * raw.alpha / plain.alpha);
  assert.ok(maxAbs(a.map((g, i) => g - b[i])) < 1e-6 * maxAbs(a), 'the background changed G(r)');
});

// Pairs at d with weights A and width σ, F(Q) = Σ (A/d) e^{−σ²Q²/2} sin(Qd), oscillating about 0
// as a real F(Q) does at high Q; G(r) over the same window is its exact transform.
const PAIRS = [[2, 6], [2.828, 12], [3.464, 8], [4, 6], [4.472, 24], [4.899, 24]].map(([d, n]) => ({ d, A: n / 6 }));
const trueF = (q) => PAIRS.reduce((t, { d, A }) => t + (A / d) * Math.exp(-0.008 * q * q / 2) * Math.sin(q * d), 0);

test('ad hoc (PDFgetX3): an unknown scale and a slowly varying error in S(Q) leave G(r) right above rpoly', () => {
  const s = shells(0, 25, 0.02, (q) => q), q = s.q, n = q.length;
  const ni = composition('Ni'), level = ni.bTot2 / 100, norm = ni.bAvg2 / 100;
  // I = α[⟨b⟩²(S − 1) + ⟨b_tot²⟩] + B(Q), α = 37, B slowly varying.
  const intensity = q.map((x) => 37 * (norm * trueF(x) / x + level) + 2 + 0.5 * x - 0.03 * x * x + 1e-3 * x ** 3);
  const iq = { edges: s.edges, intensity, coverage: new Float64Array(n).fill(1) };
  const window = { qmin: 0.5, qmax: 25 }, o = { rmin: 0.01, rmax: 10, rstep: 0.01 };
  const sq = structureFactor(iq, ni, { mode: 'adhoc', rpoly: 0.9, ...window });
  const out = transform(sq, o);
  const exact = transform({ q: sq.q, width: sq.width, F: sq.q.map(trueF) }, o).G;
  let xy = 0, xx = 0;
  out.G.forEach((g, i) => { if (out.r[i] > 1.2) { xy += g * exact[i]; xx += g * g; } });
  const k = xy / xx, peak = maxAbs(exact);
  // The polynomial's own error lives below about rpoly (PDFgetX3 Eq. 9) and fades over the
  // next Å: 2.6% of the largest G at 1.2–1.8 Å here, 1.05% at 1.8–2 Å and 0.7% beyond.
  const err = (lo, hi) => maxAbs(out.G.map((g, i) => (out.r[i] > lo && out.r[i] <= hi ? k * g - exact[i] : 0)));
  assert.ok(err(1.8, 10) < 0.015 * peak, `above 2 rpoly: max error ${err(1.8, 10)} of ${peak}`);
  assert.ok(err(1.2, 1.8) < 0.03 * peak, `rpoly to 2 rpoly: max error ${err(1.2, 1.8)} of ${peak}`);
  // The least-squares scale is only approximate: the background biases it, 15% here (12% with
  // equal weights per shell; the Q²ΔQ weights give its cubic rise at high Q more weight). Without
  // the background α is exact to 10⁻⁴ (0.8% off with equal weights).
  assert.ok(Math.abs(k - 1) < 0.16, `ad hoc scale off by ${k}`);
});

test('ad hoc with a smooth scale α(Q): a slowly varying multiplicative error is taken out', () => {
  const s = shells(0, 25, 0.02, (q) => q), q = s.q, n = q.length;
  const ni = composition('Ni'), level = ni.bTot2 / 100, norm = ni.bAvg2 / 100;
  // I = A(Q)[⟨b⟩²(S − 1) + ⟨b_tot²⟩], A rising 20× over the window, as a normalisation error would.
  const A = (x) => 37 * Math.exp(0.16 * x - 0.0016 * x * x);
  const run = (a, scaleDegree) => {
    const intensity = q.map((x) => a(x) * (norm * trueF(x) / x + level));
    return transform(structureFactor({ edges: s.edges, intensity, coverage: new Float64Array(n).fill(1) }, ni, { mode: 'adhoc', scaleDegree, qmin: 1.2, qmax: 25 }), o);
  };
  // From 1.2 Å⁻¹, where this model's S(Q) is positive (below it the analytic pairs alone give S < 0).
  const o = { rmin: 0.01, rmax: 10, rstep: 0.01 }, ref = shells(1.2, 25, 0.02, trueF);
  const exact = transform({ q: ref.q, width: ref.width, F: ref.values }, o).G;
  const error = (out) => {
    let xy = 0, xx = 0;
    out.G.forEach((g, i) => { if (out.r[i] > 1.8) { xy += g * exact[i]; xx += g * g; } });
    const k = xy / xx;
    return { k, err: maxAbs(out.G.map((g, i) => (out.r[i] > 1.8 ? k * g - exact[i] : 0))) / maxAbs(exact) };
  };
  // One α leaves the peaks wrong (they grow with A: 46% of the largest G); α(Q) of degree 2
  // gives the same G(r) as data without the error, to 10⁻⁶.
  assert.ok(error(run(A, 0)).err > 0.3);
  const smooth = run(A, 2), clean = run(() => 37, 2);
  assert.ok(maxAbs(smooth.G.map((g, i) => g - clean.G[i])) < 1e-6 * maxAbs(clean.G), 'α(Q) did not remove A(Q)');
  // What is left is the ad hoc method's own error for this window (2.5% with one α and no A).
  const e = error(smooth);
  assert.ok(e.err < 0.035 && Math.abs(e.k - 1) < 0.05, `α(Q): max error ${e.err}, scale ${e.k}`);
});

test('the density check: the slope of G(r) below the first peak against −4πρ₀', () => {
  const r = Float64Array.from({ length: 100 }, (_, i) => 0.01 * (i + 1));
  const check = densityCheck(r, r.map((x) => -4 * Math.PI * 0.08 * x * 0.9), 0.08, { rmin: 0.2, rmax: 0.9 });
  close(check.ratio, 0.9, 1e-12, 'ratio');
});

function close(a, b, tol, what) {
  assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
}

test('reducePowder: ρ₀ from the cell and the composition, and the settings it used', async () => {
  const { reducePowder, cellVolume } = await import('../js/pdf.js');
  close(cellVolume({ a: 4.0332, b: 4.0332, c: 5.0416, alpha: 90, beta: 90, gamma: 120 }), 71.0229, 1e-3, 'hexagonal cell volume');
  close(cellVolume(CUBIC), 64, 1e-9, 'cubic');
  chains[24] ??= reduce(1, () => 0);
  const out = reducePowder(chains[24], { formula: 'NaCl', z: 4, mode: 'absolute', qmin: 1, qmax: 7.5, rmax: 10 }, CUBIC);
  close(out.rho0, 8 / 64, 1e-12, 'ρ₀');
  assert.equal(out.gr.r.length, 1000);
  assert.throws(() => reducePowder(chains[24], {}, CUBIC), /composition/);
});

test('ρ₀ outside the range of solids gets a note about Z and the file cell', async () => {
  const { rho0Note } = await import('../js/pdf.js');
  assert.equal(rho0Note(0.074, CUBIC), null);
  assert.match(rho0Note(0.0094, { a: 8.03, b: 8.02, c: 10.03 }), /low for a solid.*Z.*a 8\.030/);
  assert.match(rho0Note(0.5, null), /high/);
});

test('the spike guard: isolated hot voxels that dominate the shell means are flagged, clean data are not', () => {
  chains[24] ??= reduce(1, () => 0);
  const window = { qmin: 1, qmax: 7.5 };
  const clean = structureFactor(chains[24], comp, { mode: 'adhoc', ...window });
  assert.ok(clean.spikes.medianShare < 0.04, `clean: ${clean.spikes.medianShare}`);
  assert.equal(clean.spikes.warning, null);
  // Plant one isolated voxel 10⁵ times the median in every other shell, as a reduction's
  // normalisation leaves at the edge of the measured region.
  const v = crystalVolume(241, 1 / 24), plan = powderPlan(v.dims, CUBIC, { bins: [0.05], qmax: 7.8 });
  const g = 2 * Math.PI / A, n = 241, c = (i) => (i - 120) / 24;
  for (let k = 0; k < 160; k += 2) {
    const q = 1 + 0.05 * k / 2 + 0.025, h = Math.round(q / g * 24) ; // a voxel on the H axis near |Q| = q
    const i0 = 120 + h, flat = i0 + n * (120 + 3 + n * (120 + 5));
    if (i0 < n && Math.abs(g * Math.hypot(c(i0), c(123), c(125)) - q) < 0.1) v.volume[flat] = 1e5;
  }
  const spiky = structureFactor(powderAverage(v.volume, v.shape, plan, [IDENTITY_MAP], null, null), comp, { mode: 'adhoc', ...window });
  assert.ok(spiky.spikes.medianShare > 0.04, `spiky: ${spiky.spikes.medianShare}`);
  assert.match(spiky.spikes.warning, /coverage-edge/);
  assert.ok(spiky.spikes.shells.length > 10 && spiky.spikes.shells.every(([q, s]) => q >= 1 && q <= 7.5 && s > 0.25));
  // A single shell dominated by one voxel is a note, not a warning: a sharp Bragg peak can do that.
  const one = spikeCheck({ top: Float64Array.of(0.01, 0.6, 0.01) }, [0, 1, 2], [1, 2.49, 3]);
  assert.equal(one.warning, null);
  assert.match(one.note, /1 shell \(\|Q\| 2\.49/);
});

test('missing shells keep their Q in the plotted curve and the files, and datasets align by Q', async () => {
  const { pdfSeries, pdfText, reducePowder } = await import('../js/pdf.js');
  // Codex review of #20: shell 2–3 has no data.
  const iq = { edges: Float64Array.of(1, 2, 3, 4, 5), intensity: Float64Array.of(1, NaN, 2, 3), sigma: Float64Array.of(0.1, NaN, 0.1, 0.1),
    coverage: Float64Array.of(1, 0, 1, 1), voxels: Float64Array.of(5, 0, 5, 5) };
  const red = reducePowder(iq, { formula: 'Ni', mode: 'absolute', qmin: 1, qmax: 5, rmax: 2 }, CUBIC);
  assert.deepEqual(Array.from(red.sq.q), [1.5, 3.5, 4.5]);
  const s = pdfSeries('sq', red, iq), mid = (b) => (s.edges[b] + s.edges[b + 1]) / 2;
  const shown = [];
  for (let b = 0; b < s.intensity.length; b++) if (Number.isFinite(s.intensity[b])) shown.push([mid(b), s.coverage[b]]);
  assert.deepEqual(shown, [[1.5, 1], [3.5, 1], [4.5, 1]]);
  // A second dataset missing a different shell: the file's rows are by Q, each value on its own shell.
  const iq2 = { ...iq, intensity: Float64Array.of(1, 1.5, 2, NaN), coverage: Float64Array.of(1, 1, 1, 0) };
  const red2 = reducePowder(iq2, { formula: 'Ni', mode: 'absolute', qmin: 1, qmax: 5, rmax: 2 }, CUBIC);
  const text = pdfText('sq', [['A', 'a', s], ['B', 'b', pdfSeries('sq', red2, iq2)]], []);
  const rows = text.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(' ').map(Number));
  assert.deepEqual(rows.map((r) => r[0]), [1.5, 2.5, 3.5, 4.5]);
  const at = (q) => rows.find((r) => r[0] === q);
  assert.ok(Number.isNaN(at(2.5)[1]) && Number.isFinite(at(2.5)[3]), 'A has no 2.5 shell, B has');
  assert.ok(Number.isFinite(at(4.5)[1]) && Number.isNaN(at(4.5)[3]), 'B has no 4.5 shell, A has');
  close(at(1.5)[1], red.sq.S[0], 1e-6, 'A at 1.5');
  close(at(2.5)[3], red2.sq.S[1], 1e-6, 'B at 2.5');
});

test('a correction with more coefficients than the shells can carry is refused, not applied', () => {
  // Codex review of #20: three shells at 20 Å⁻¹ ask for a polynomial of degree 5.8.
  const ni = composition('Ni');
  const iq = { edges: Float64Array.of(20, 20.1, 20.2, 20.3), intensity: Float64Array.of(1, 2, 1), coverage: Float64Array.of(1, 1, 1) };
  assert.throws(() => structureFactor(iq, ni, { qmin: 20, qmax: 20.3 }), /coefficients.*to 3 shells/);
  // Without the polynomial the same shells give S(Q), and the smooth scale is refused the same way.
  assert.ok(structureFactor(iq, ni, { qmin: 20, qmax: 20.3, rpoly: 0 }).F.some((f) => Math.abs(f) > 0.1));
  assert.throws(() => structureFactor(iq, ni, { qmin: 20, qmax: 20.3, rpoly: 0, scaleDegree: 2 }), /coefficients.*to 3 shells/);
});

test('the spike guard takes the median of an even number of shells as the mean of the middle two', async () => {
  const { spikeCheck } = await import('../js/pdf.js');
  // Codex review of #20: shares 0.01 and 0.05 have the median 0.03, under the 0.04 threshold.
  const iq = { top: Float64Array.of(0.01, 0.05) };
  const r = spikeCheck(iq, [0, 1], [1, 2]);
  close(r.medianShare, 0.03, 1e-12, 'median');
  assert.equal(r.warning, null);
  close(spikeCheck({ top: Float64Array.of(0.05, 0.01, 0.2) }, [0, 1, 2], [1, 2, 3]).medianShare, 0.05, 1e-12, 'odd');
});

test('the spike guard warns of one isolated hot voxel, and not of a sharp Bragg peak that spans its neighbours', () => {
  // Codex re-check of #20: a 31³ grid, cubic a = 2π Å (|Q| = |hkl|), all 1 except (5,2,1) = 10⁶.
  const axis31 = (letter) => ({ label: letter, frame: 'HKL', units: 'r.l.u.', basis: parseBasis(`[${[...'HKL'].map((x) => (x === letter ? x : 0))}]`),
    edges: Float64Array.from({ length: 32 }, (_, i) => -15.5 + i) });
  const dims = [axis31('H'), axis31('K'), axis31('L')], cell = { a: 2 * Math.PI, b: 2 * Math.PI, c: 2 * Math.PI, alpha: 90, beta: 90, gamma: 90 };
  const at = (h, k, l) => (h + 15) + 31 * ((k + 15) + 31 * (l + 15));
  const plan = powderPlan(dims, cell, { edges: Array.from({ length: 23 }, (_, i) => 1 + 0.5 * i), split: 1 });
  const ni = composition('Ni'), window = { mode: 'absolute', qmin: 1, qmax: 12 };
  const spiked = new Float32Array(31 ** 3).fill(1);
  spiked[at(5, 2, 1)] = 1e6;
  const s = structureFactor(powderAverage(spiked, [31, 31, 31], plan, [IDENTITY_MAP], null, null), ni, window).spikes;
  assert.ok(s.medianShare < 0.04, 'the median alone misses it');
  assert.match(s.warning ?? '', /5\.25/, 'an isolated hot voxel at |Q| 5.25 warns');
  // A sharp Bragg peak five times its brightest neighbour, as the masked volume's 00l peak (5.1):
  // it fills its shell but sits on a peak footprint, so it is a note, not a warning.
  const bragg = new Float32Array(31 ** 3).fill(1);
  bragg[at(5, 2, 1)] = 1e6;
  for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) bragg[at(5 + a, 2 + b, 1 + c)] = 2e5;
  const t = structureFactor(powderAverage(bragg, [31, 31, 31], plan, [IDENTITY_MAP], null, null), ni, window).spikes;
  assert.equal(t.warning, null);
  assert.match(t.note ?? '', /5\.25/);
});

test('absolute scale: an ideal gas, I = the self term in barn sr⁻¹ atom⁻¹, gives S(Q) = 1 for neutrons and X-rays', async () => {
  // Review of #20 (P1): X-rays gave S = 10.1 for I = r_e²⟨f(Q)²⟩. Classical electron radius
  // r_e = 2.8179403262 fm (CODATA 2018): r_e² = 0.0794 barn.
  const { xrayFormFactor } = await import('../js/scattering.js');
  const re2 = 2.8179403262 ** 2 / 100, s = shells(0.5, 20, 0.05, (q) => q), n = s.q.length;
  const flat = (comp, perShell) => structureFactor({ edges: s.edges, intensity: s.q.map(perShell), coverage: new Float64Array(n).fill(1) }, comp, { mode: 'absolute', qmin: 0.5, qmax: 20 });
  const nio = composition('NiO', { radiation: 'xray' });
  const x = flat(nio, (q) => re2 * (xrayFormFactor('Ni', q) ** 2 + xrayFormFactor('O', q) ** 2) / 2);
  assert.ok(maxAbs(x.S.map((v) => v - 1)) < 1e-9, `X-ray S − 1 up to ${maxAbs(x.S.map((v) => v - 1))}`);
  const nn = composition('NiO');
  const y = flat(nn, () => nn.bTot2 / 100);
  assert.ok(maxAbs(y.S.map((v) => v - 1)) < 1e-12, 'neutron');
});

test('X-ray G_K, D and T are in barn: ⟨b⟩² is r_e²⟨f(0)⟩²', async () => {
  // Review of #20 (P2): for NiO with G = 1, D was ⟨f(0)⟩²/100 = 3.24 instead of r_e²⟨f(0)⟩² = 25.7 barn Å⁻².
  const { pdfColumns } = await import('../js/pdf.js');
  const { xrayFormFactor } = await import('../js/scattering.js');
  const re2 = 2.8179403262 ** 2 / 100, f0 = (xrayFormFactor('Ni', 0) + xrayFormFactor('O', 0)) / 2;
  const r = Float64Array.of(1, 2), G = Float64Array.of(1, 1), rho0 = 0.1;
  const red = { comp: composition('NiO', { radiation: 'xray' }), rho0, sq: {}, gr: { r, G, dG: Float64Array.of(0.1, 0.1) } };
  const D = pdfColumns(red, 'D'), T = pdfColumns(red, 'T'), GK = pdfColumns(red, 'GK');
  close(D.y[0], re2 * f0 * f0, 1e-9, 'D (barn Å⁻²)');
  close(D.dy[0], 0.1 * re2 * f0 * f0, 1e-9, 'σ_D');
  close(T.y[1], re2 * f0 * f0 * (1 + 4 * Math.PI * rho0 * 2), 1e-9, 'T');
  close(GK.y[1], re2 * f0 * f0 / (4 * Math.PI * rho0 * 2), 1e-9, 'G_K');
  // Neutrons are unchanged: ⟨b⟩² in fm², /100 for barn.
  const n = { ...red, comp: composition('NiO') };
  close(pdfColumns(n, 'D').y[0], composition('NiO').bAvg2 / 100, 1e-12, 'neutron D');
});

test('shells without data inside the Q window are named in a note: they count as F(Q) = 0 in G(r)', async () => {
  // Review of #20 (P3): three missing shells moved G(r) by 2.4% of its largest value, silently.
  const { reducePowder, pdfHeader } = await import('../js/pdf.js');
  const edges = Float64Array.from({ length: 41 }, (_, i) => 1 + 0.1 * i), n = 40;
  const intensity = Float64Array.from({ length: n }, (_, i) => 1 + 0.1 * Math.sin(i));
  const iq = { edges, intensity, coverage: new Float64Array(n).fill(1) };
  const full = reducePowder(iq, { formula: 'Ni', mode: 'absolute', qmin: 1, qmax: 5, rmax: 2 }, CUBIC);
  assert.deepEqual(full.sq.gaps, []);
  assert.equal(full.sq.gapNote, null);
  const holed = { ...iq, intensity: intensity.map((x, i) => (i === 10 || i === 11 || i === 25 ? NaN : x)) };
  const red = reducePowder(holed, { formula: 'Ni', mode: 'absolute', qmin: 1, qmax: 5, rmax: 2 }, CUBIC);
  assert.deepEqual(red.sq.gaps.map(([lo, hi, k]) => [Number(lo.toFixed(2)), Number(hi.toFixed(2)), k]), [[2, 2.2, 2], [3.5, 3.6, 1]]);
  assert.match(red.sq.gapNote, /3 shells.*2\.00–2\.20.*3\.50–3\.60.*F\(Q\) = 0/);
  assert.ok(pdfHeader(red, 'gr').some((l) => /^# note: .*2\.00–2\.20/.test(l)), 'the file header names the gap');
});

test('ad hoc α is not biased by the Bragg-free stretch below the first peak (fcc Ni crystal)', () => {
  // Review of #20 (for the owner, 7a): fitted with equal weight per shell, α came out 0.84–0.90 on a
  // Ni crystal (true 1), because S − 1 ≈ −1 from 0 to the first peak at 3.09 Å⁻¹, and the G(r)
  // peaks 10–18% high. Weighted by the shells' reciprocal volume (Q²ΔQ, each voxel once), the
  // bias is set by the density sum rule ∫Q²[S − 1]dQ = −2π²ρ₀, under 1% here.
  const a = 3.524, U = 0.005, s = 0.15, per = 16, n = 10 * per + 1, w = 1 / per, g = 2 * Math.PI / a;
  const ni = composition('Ni'), b = ni.lengths.Ni, c = (i) => (i - (n - 1) / 2) * w;
  const value = new Float32Array(n ** 3);
  for (let i2 = 0, p = 0; i2 < n; i2++) for (let i1 = 0; i1 < n; i1++) for (let i0 = 0; i0 < n; i0++, p++) {
    value[p] = (ni.bTot2 - b * b * Math.exp(-U * g * g * (c(i0) ** 2 + c(i1) ** 2 + c(i2) ** 2))) / 100;
  }
  // fcc: h, k, l all even or all odd, F = 4b e^{−UG²/2}; P(G) = (2π)³/(a³·4) |F|².
  const reach = Math.ceil(4.5 * s / (g * w)), norm3 = 1 / ((2 * Math.PI) ** 1.5 * s ** 3);
  for (let h = -9; h <= 9; h++) for (let k = -9; k <= 9; k++) for (let l = -9; l <= 9; l++) {
    if ((h & 1) !== (k & 1) || (h & 1) !== (l & 1) || (!h && !k && !l)) continue;
    const G = [h, k, l].map((x) => g * x), G2 = G.reduce((t, x) => t + x * x, 0);
    const P = (2 * Math.PI) ** 3 / (a ** 3 * 4) * (4 * b * Math.exp(-U * G2 / 2)) ** 2 / 100;
    const centre = [h, k, l].map((x) => Math.round(x * per + (n - 1) / 2));
    for (let x = -reach; x <= reach; x++) for (let y = -reach; y <= reach; y++) for (let z = -reach; z <= reach; z++) {
      const i = [centre[0] + x, centre[1] + y, centre[2] + z];
      if (i.some((v) => v < 0 || v >= n)) continue;
      const dq2 = i.reduce((t, v, m) => t + (g * c(v) - G[m]) ** 2, 0);
      value[i[0] + n * (i[1] + n * i[2])] += P * norm3 * Math.exp(-dq2 / (2 * s * s));
    }
  }
  const axis = (letter) => ({ label: letter, frame: 'HKL', units: 'r.l.u.', basis: parseBasis(`[${[...'HKL'].map((x) => (x === letter ? x : 0))}]`),
    edges: Float64Array.from({ length: n + 1 }, (_, i) => -n * w / 2 + i * w) });
  const cell = { a, b: a, c: a, alpha: 90, beta: 90, gamma: 90 };
  const iq = powderAverage(value, [n, n, n], powderPlan([axis('H'), axis('K'), axis('L')], cell, { bins: [0.05], qmax: 5 * g * 0.98 }), [IDENTITY_MAP], null, null);
  const o = { rmin: 0.5, rmax: 10, rstep: 0.01 };
  for (const qmin of [qWindow(iq).qmin, 0.5, 1]) {
    const window = { qmin, qmax: qWindow(iq).qmax };
    const peak = maxAbs(transform(structureFactor(iq, ni, { mode: 'absolute', rpoly: 0, ...window }), o).G);
    const ad = structureFactor(iq, ni, { mode: 'adhoc', ...window });
    assert.ok(Math.abs(ad.alpha - 1) < 0.01, `window from ${qmin}: α ${ad.alpha}`);
    const ratio = maxAbs(transform(ad, o).G) / peak;
    assert.ok(Math.abs(ratio - 1) < 0.04, `window from ${qmin}: largest G ${ratio} of the absolute one`);
  }
});

test('the spike guard warns of an isolated hot voxel that gives a fifth of its shell, not only over a quarter', () => {
  // Review of #20 (for the owner, 7b): on a 61³ volume one voxel 1000× its neighbours raised its
  // shell by a third, under the ¼ share, with neither a warning nor a note.
  const m = 61, h = (m - 1) / 2, axis = (letter) => ({ label: letter, frame: 'HKL', units: 'r.l.u.', basis: parseBasis(`[${[...'HKL'].map((x) => (x === letter ? x : 0))}]`),
    edges: Float64Array.from({ length: m + 1 }, (_, i) => -h - 0.5 + i) });
  const dims = [axis('H'), axis('K'), axis('L')], cell = { a: 2 * Math.PI, b: 2 * Math.PI, c: 2 * Math.PI, alpha: 90, beta: 90, gamma: 90 };
  const at = (x, y, z) => (x + h) + m * ((y + h) + m * (z + h));
  const plan = powderPlan(dims, cell, { edges: Array.from({ length: 57 }, (_, i) => 1 + 0.5 * i), split: 1 });
  const ni = composition('Ni'), window = { mode: 'absolute', qmin: 1, qmax: 29 };
  const hot = new Float32Array(m ** 3).fill(1);
  hot[at(20, 7, 3)] = 1000; // |Q| 21.4: its shell holds about 3000 voxels
  const iq = powderAverage(hot, [m, m, m], plan, [IDENTITY_MAP], null, null), k = iq.edges.findIndex((e) => e > 21.4) - 1;
  assert.ok(iq.top[k] > 0.1 && iq.top[k] < 0.25, `share ${iq.top[k]}`);
  const s = structureFactor(iq, ni, window).spikes;
  assert.match(s.warning ?? '', /21\.25/, 'warns');
  // A Bragg peak narrower than a voxel but on a footprint (neighbours a fifth of it) stays quiet.
  const bragg = Float32Array.from(hot);
  for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) bragg[at(20 + a, 7 + b, 3 + c)] = 200;
  assert.equal(structureFactor(powderAverage(bragg, [m, m, m], plan, [IDENTITY_MAP], null, null), ni, window).spikes.warning, null);
});
