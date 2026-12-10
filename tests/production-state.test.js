import assert from 'node:assert/strict';
import test from 'node:test';

import { datasetId, fieldNumber, fieldText, isRegion, readSession, regionKey, scaleText, shownRegion, titleKey } from '../js/production-state.js';

test('an empty field is no number, not 0', () => {
  for (const text of ['', ' ', '\t']) assert.ok(Number.isNaN(fieldNumber(text)), JSON.stringify(text));
  assert.equal(fieldNumber('0'), 0);
  assert.equal(fieldNumber('-10'), -10);
  assert.equal(fieldNumber(' 2.5 '), 2.5);
  assert.ok(Number.isNaN(fieldNumber('abc')));
});

test('a field that was empty stays empty when its region is stored and read again', () => {
  const stored = JSON.parse(JSON.stringify({ u: [fieldNumber(''), 10] }));
  assert.deepEqual(stored.u.map(fieldText), ['', '10']);
  assert.equal(fieldText(0), '0');
  assert.equal(fieldText(-5.05), '-5.05');
  assert.equal(fieldText(0.1 + 0.2), '0.3');
});

const stats = (over = {}) => ({ valid: 632043, min: 0, max: 590.25, ...over });
const t300 = datasetId('demo_300K.nxs', 1500000, stats()), t10 = datasetId('demo_10K.nxs', 1500000, stats({ max: 801.5 }));

test('a dataset is told from another of the same name and size, and known when opened again', () => {
  assert.equal(datasetId('volume.nxs', 100, stats()), datasetId('volume.nxs', 100, stats()));
  // 300K/volume.nxs and 10K/volume.nxs on one grid: only the intensities differ.
  assert.notEqual(datasetId('volume.nxs', 100, stats()), datasetId('volume.nxs', 100, stats({ max: 801.5 })));
  assert.notEqual(datasetId('volume.nxs', 100, stats()), datasetId('volume.nxs', 101, stats()));
  assert.notEqual(datasetId('volume.nxs', 100, stats()), datasetId('other.nxs', 100, stats()));
});

test('a typed region belongs to file A and the slice: the same for A, B and both, gone with another file', () => {
  const alone = regionKey({ a: t300, shown: [t300] }, 'hk');
  assert.equal(regionKey({ a: t300, shown: [t300, t10] }, 'hk'), alone);
  assert.equal(regionKey({ a: t300, shown: [t10] }, 'hk'), alone);
  assert.notEqual(regionKey({ a: t300, shown: [t300] }, 'hl'), alone);
  assert.notEqual(regionKey({ a: t10, shown: [t10] }, 'hk'), alone);
});

test('a typed title belongs to the datasets shown, in order, and the slice', () => {
  const alone = titleKey({ a: t300, shown: [t300] }, 'hk');
  assert.notEqual(titleKey({ a: t10, shown: [t10] }, 'hk'), alone);
  // Compared: B alone and both have titles of their own, though A is the same file.
  assert.notEqual(titleKey({ a: t300, shown: [t10] }, 'hk'), alone);
  assert.notEqual(titleKey({ a: t300, shown: [t300, t10] }, 'hk'), alone);
  // A and B exchanged: a title "a: 300 K, b: 10 K" would be wrong.
  assert.notEqual(titleKey({ a: t10, shown: [t10, t300] }, 'hk'), titleKey({ a: t300, shown: [t300, t10] }, 'hk'));
  assert.notEqual(titleKey({ a: t300, shown: [t300] }, 'kl'), alone);
  // The same dataset under another letter keeps its title.
  assert.equal(titleKey({ a: t10, shown: [t300] }, 'hk'), alone);
});

test('a session from before MOTIF\'s fonts and the two text sizes is read as what it was', () => {
  assert.deepEqual(readSession({ font: 'sans', fontPt: 7 }), { font: 'Helvetica', fontTyped: false, fontPt: 7, labelPt: 7 });
  assert.equal(readSession({ font: 'serif' }).font, 'Times New Roman');
  assert.equal(readSession({ font: 'page' }).font, 'Helvetica');
  // What is kept now is read as it is.
  const now = { font: 'Open Sans', fontTyped: false, fontPt: 9, labelPt: 10 };
  assert.deepEqual(readSession(now), now);
  // A typed name stays typed, also when it is one of the list; one not in the list is a typed one.
  assert.deepEqual(readSession({ font: 'Arial', fontTyped: true }), { font: 'Arial', fontTyped: true });
  assert.deepEqual(readSession({ font: 'Some Font' }), { font: 'Some Font', fontTyped: true });
  assert.deepEqual(readSession(null), {});
});

test('the region of a slice not on screen: the one typed for it, if it is one, else its view, as its fields would give it', () => {
  const view = { u: [-10 / 3, 10 / 3], v: [-5, 5] }, typed = { u: [-2, 2], v: [0, 1.5] };
  assert.deepEqual(shownRegion(typed, view), typed);
  assert.deepEqual(shownRegion(undefined, view), { u: [-3.33333, 3.33333], v: [-5, 5] });
  // A region being typed, or stored with an empty field (null in JSON), is none.
  for (const r of [{ u: [NaN, 2], v: [0, 1] }, { u: [null, 2], v: [0, 1] }, { u: [2, 2], v: [0, 1] }, { u: [3, 2], v: [0, 1] }, { u: [0, 1] }, {}, null]) {
    assert.equal(isRegion(r), false);
    assert.deepEqual(shownRegion(r, view), { u: [-3.33333, 3.33333], v: [-5, 5] });
  }
  assert.equal(isRegion(typed), true);
});

test('the scale in words: the length of a unit of each axis', () => {
  const hkl = (name) => ({ name, units: 'r.l.u.' });
  assert.equal(scaleText([hkl('H'), hkl('K')], { u: 3.73812, v: 3.73812 }), 'H 3.738 and K 3.738 mm per r.l.u.');
  assert.equal(scaleText([hkl('K'), { name: 'E', units: 'meV' }], { u: 12.5, v: 0.51234 }), 'K 12.5 mm per r.l.u., E 0.5123 mm per meV');
  assert.equal(scaleText([{ name: 'x', units: '' }, { name: 'y', units: '' }], { u: 1, v: 2 }), 'x 1 and y 2 mm per unit');
});
