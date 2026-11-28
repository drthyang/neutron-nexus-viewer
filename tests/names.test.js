import assert from 'node:assert/strict';
import test from 'node:test';

import { distinctParts } from '../js/names.js';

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
