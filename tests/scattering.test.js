import assert from 'node:assert/strict';
import test from 'node:test';

import { composition, parseFormula, xrayFormFactor } from '../js/scattering.js';

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
// σ_s = 4π b_tot², in barn from fm.
const sigma = (bTot) => 4 * Math.PI * bTot * bTot / 100;

test('formulas: elements, fractional counts, spaces and Z', () => {
  assert.deepEqual(parseFormula('Fe3.26Ge2'), [['Fe', 3.26], ['Ge', 2]]);
  assert.deepEqual(parseFormula(' Mn O '), [['Mn', 1], ['O', 1]]);
  assert.deepEqual(parseFormula('D2O'), [['D', 2], ['O', 1]]);
  assert.deepEqual(parseFormula('NiO2Ni'), [['Ni', 2], ['O', 2]]);
  assert.throws(() => parseFormula('Xx2'), /Xx/);
  assert.throws(() => parseFormula('Fe-2'), /formula/);
  assert.throws(() => parseFormula(''), /formula/);
  assert.equal(composition('MnO', { z: 4 }).atomsPerCell, 8);
});

test('neutron coefficients reproduce Peterson et al. (2021) Table 10, from their Table 9 lengths', () => {
  // Table 9: b_coh and b_tot (fm); Table 10: <b_tot^2>, <b_coh>^2 (fm^2) and L.
  const mno = composition('MnO', { lengths: { Mn: { b: -3.73, sigmaS: sigma(4.1363) }, O: { b: 5.803, sigmaS: sigma(5.8032) } } });
  close(mno.bTot2, 25.393, 5e-4, '<b_tot²> MnO');
  close(mno.bAvg2, 1.074, 5e-4, '<b>² MnO');
  close(mno.laue, 22.636, 5e-3, 'L MnO');
  const ar = composition('Ar', { lengths: { Ar: { b: 1.909, sigmaS: sigma(2.3313) } } });
  close(ar.bTot2, 5.435, 5e-4, '<b_tot²> Ar');
  close(ar.bAvg2, 3.644, 5e-4, '<b>² Ar');
  close(ar.laue, 0.491, 5e-4, 'L Ar');
  // Faber–Ziman weights: signed, the cross term counted twice, summing to 1.
  const w = Object.fromEntries(mno.weights.map(({ i, j, w }) => [`${i}-${j}`, w]));
  close(w['Mn-Mn'], 3.238, 2e-3, 'W MnMn');
  close(w['O-O'], 7.836, 2e-3, 'W OO');
  close(w['Mn-O'], -2 * 5.037, 4e-3, 'W MnO');
  close(mno.weights.reduce((s, x) => s + x.w, 0), 1, 1e-12, 'ΣW');
});

test('neutron table: Sears / NIST values', () => {
  // NIST (Sears 1992) b_c in fm, σ_inc in barn.
  const one = (el) => composition(el);
  close(one('Fe').bAvg, 9.45, 1e-9, 'b Fe');
  close(one('Ge').bAvg, 8.185, 1e-9, 'b Ge');
  close(one('Ni').bAvg, 10.3, 1e-9, 'b Ni');
  close(one('O').bAvg, 5.803, 1e-3, 'b O');
  // <b_tot²> = <b²> + σ_inc/4π (σ in barn = 100 fm²): Fe 0.40 b, Ni 5.2 b, V 5.08 b.
  close(one('Fe').bTot2 - one('Fe').b2Avg, 40 / (4 * Math.PI), 1e-9, 'Fe incoherent');
  close(one('Ni').bTot2 - one('Ni').b2Avg, 520 / (4 * Math.PI), 1e-9, 'Ni incoherent');
  // σ_coh = 4π b² holds to the table's rounding.
  close(4 * Math.PI * 9.45 ** 2 / 100, 11.22, 0.01, 'σ_coh Fe');
});

test('absorbing nuclei: the pair weight is Re(b_i b_j*), and <|b|²> uses |b|²', () => {
  const gd = composition('Gd');
  close(gd.bAvg2, 9.5 ** 2 + 13.6 ** 2, 1e-9, '|<b>|² Gd');
  close(gd.b2Avg, 9.5 ** 2 + 13.6 ** 2, 1e-9, '<|b|²> Gd');
});

test('number density and atoms per cell', () => {
  const c = composition('Fe3.26Ge2');
  close(c.atomsPerCell, 5.26, 1e-12, 'N');
  close(c.fractions.Fe, 3.26 / 5.26, 1e-12, 'c Fe');
});

test('X-ray form factors match xraydb (Waasmaier & Kirfel 1995, an independent transcription)', () => {
  close(xrayFormFactor('Fe', 0), 25.994603, 1e-5, 'f Fe 0');
  close(xrayFormFactor('Fe', 6), 11.983069, 1e-5, 'f Fe 6');
  close(xrayFormFactor('Ge', 10), 10.204459, 1e-5, 'f Ge 10');
  close(xrayFormFactor('O', 3), 4.984829, 1e-5, 'f O 3');
  const x = composition('MnO', { radiation: 'xray' });
  const at = x.at(4);
  const fMn = xrayFormFactor('Mn', 4), fO = xrayFormFactor('O', 4);
  close(at.bAvg2, ((fMn + fO) / 2) ** 2, 1e-9, '<f>²');
  close(at.b2Avg, (fMn ** 2 + fO ** 2) / 2, 1e-9, '<f²>');
  // Real-space weights use f(0), close to Z.
  close(x.bAvg, (xrayFormFactor('Mn', 0) + xrayFormFactor('O', 0)) / 2, 1e-12, '<f(0)>');
});
