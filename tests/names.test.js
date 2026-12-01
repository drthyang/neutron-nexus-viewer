import assert from 'node:assert/strict';
import test from 'node:test';

import { axisWord, distinctParts, nameStart, sliceName } from '../js/names.js';

test('compared files are labelled by the words that differ', () => {
  assert.deepEqual(distinctParts(['demo_300K.nxs', 'demo_10K.nxs']), ['300K', '10K']);
  assert.deepEqual(distinctParts(['CsV3Sb5_300K_sym.nxs', 'CsV3Sb5_10K_sym.nxs']), ['300K', '10K']);
  // Three and four datasets: the words all of them share go.
  assert.deepEqual(distinctParts(['run_300K.nxs', 'run_100K.nxs', 'run_10K.nxs']), ['300K', '100K', '10K']);
  assert.deepEqual(distinctParts(['s 5 K.h5', 's 50 K.h5', 's 150 K.h5', 's 300 K.h5']), ['5', '50', '150', '300']);
  // Several words differ: they stay together, without the separators around them.
  assert.deepEqual(distinctParts(['a_xray_300K.nxs', 'a_neutron_10K.nxs']), ['xray_300K', 'neutron_10K']);
  // Names with nothing in common are their own labels, without the shared extension.
  assert.deepEqual(distinctParts(['first.nxs', 'second.nxs']), ['first', 'second']);
});

test('no short labels when the names have no clean differing part', () => {
  // One dataset alone, or the same file twice.
  assert.equal(distinctParts(['demo_300K.nxs']), null);
  assert.equal(distinctParts(['demo.nxs', 'demo.nxs']), null);
  // One name is the other with a word added: nothing is left of the shorter one.
  assert.equal(distinctParts(['demo_300K.nxs', 'demo_300K_sym.nxs']), null);
  // Two of three share their part.
  assert.equal(distinctParts(['a_1.nxs', 'a_1.nxs', 'a_2.nxs']), null);
  // A part too long for a tag.
  assert.equal(distinctParts(['a_long_description_of_the_first_sample.nxs', 'b.nxs']), null);
});

test('the cases the tags and chips depend on', () => {
  // Case matters: words that differ only in case are different words.
  assert.deepEqual(distinctParts(['Demo_300K.nxs', 'demo_300k.nxs']), ['Demo_300K', 'demo_300k']);
  assert.deepEqual(distinctParts(['run_300K.nxs', 'run_300k.nxs']), ['300K', '300k']);
  // Only the extension differs: the extension is the label.
  assert.deepEqual(distinctParts(['scan.nxs', 'scan.h5']), ['nxs', 'h5']);
  // Numbers alone.
  assert.deepEqual(distinctParts(['scan_0012.nxs', 'scan_0345.nxs']), ['0012', '0345']);
  assert.deepEqual(distinctParts(['12.nxs', '345.nxs']), ['12', '345']);
  // Identical names, and one name the start of the other: no labels.
  assert.equal(distinctParts(['a_1.nxs', 'a_1.nxs']), null);
  assert.equal(distinctParts(['scan.nxs', 'scan.nxs.bak']), null);
  assert.equal(distinctParts(['scan_1.nxs', 'scan_1_2.nxs']), null);
  // No names, and names without separators.
  assert.equal(distinctParts([]), null);
  assert.deepEqual(distinctParts(['alpha', 'beta']), ['alpha', 'beta']);
});

test('a name that does not fit keeps its start', () => {
  const upTo = (n) => (t) => t.length <= n;
  assert.equal(nameStart('demo_300K.nxs', upTo(20)), 'demo_300K.nxs');
  assert.equal(nameStart('demo_300K.nxs', upTo(10)), 'demo_300K…');
  assert.equal(nameStart('demo_300K.nxs', upTo(2)), 'd…');
  // Never cut at the start, and nothing when not even one character fits.
  assert.ok(!nameStart('demo_300K.nxs', upTo(6)).startsWith('…'));
  assert.equal(nameStart('demo_300K.nxs', upTo(1)), '');
});

test('an axis label as a word of a file name', () => {
  assert.deepEqual(['H', '[H,H,0]', '[-K,K,0]', '[H, 0.5H, 0]', '[−K,K,0]', 'x', 'Q_x'].map(axisWord), ['H', 'HH0', '-KK0', 'H0.5H0', '-KK0', 'x', 'Q_x']);
});

test("a slice's file name: the dataset, the plane, the cut, and the region when it is not the whole plane", () => {
  const axis = (label, lo, hi) => ({ label, edges: Float64Array.of(lo, 0, hi) });
  const hkl = [axis('H', -12.0125, 12.0125), axis('K', -12.0125, 12.0125), axis('L', -5, 5)];
  const whole = { u: [-12.0125, 12.0125], v: [-12.0125, 12.0125] };
  const name = (center, region = whole) => sliceName('demo_300K', hkl, center, region);
  assert.deepEqual([0, -1.5, 0.1 + 0.2, -0].map((c) => name(c)), ['demo_300K_HK_L0', 'demo_300K_HK_L-1.5', 'demo_300K_HK_L0.3', 'demo_300K_HK_L0']);
  // Different regions have different names: one axis cut, both, and fractions.
  assert.equal(name(0, { u: [-10, 10], v: [-10, 10] }), 'demo_300K_HK_L0_H-10to10_K-10to10');
  assert.equal(name(0, { ...whole, v: [-0.5, 2.25] }), 'demo_300K_HK_L0_K-0.5to2.25');
  // The whole plane typed in the region's fields, with their 6 digits, is still the whole plane; one end less is not.
  const third = axis('H', -10 / 3, 10 / 3);
  assert.equal(sliceName('s', [third, hkl[1], hkl[2]], 0, { ...whole, u: [-3.33333, 3.33333] }), 's_HK_L0');
  assert.equal(name(0, { ...whole, u: [-12.0125, 12] }), 'demo_300K_HK_L0_H-12.0125to12');
  // Axes of more than one letter are set apart from each other and from their numbers.
  const hh = [axis('[H,H,0]', -4, 4), axis('L', -4, 4), axis('[-K,K,0]', -1, 1)];
  assert.equal(sliceName('s', hh, 0, { u: [-4, 4], v: [-4, 4] }), 's_HH0_L_-KK0_0');
  assert.equal(sliceName('s', hh, 0.25, { u: [-2, 2], v: [-1, 1] }), 's_HH0_L_-KK0_0.25_HH0_-2to2_L-1to1');
  // Nothing but letters, digits, "_", "-" and ".", and no runs of "_".
  for (const n of [name(-1.5, { u: [-10, 10], v: [0, 1] }), sliceName('s', hh, 0.25, { u: [-2, 2], v: [-1, 1] })]) assert.match(n, /^(?!.*__)[\w.-]+$/);
});
