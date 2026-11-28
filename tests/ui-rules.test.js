import assert from 'node:assert/strict';
import test from 'node:test';

import { foldsWhenApplied, gridSwitch, rowWraps } from '../js/ui-rules.js';

test('the grid switch is the HKL grid on r.l.u. axes only', () => {
  const hkl = [{ frame: 'HKL', units: 'r.l.u.' }, { frame: 'HKL', units: 'r.l.u.' }, { frame: 'HKL', units: 'r.l.u.' }];
  assert.equal(gridSwitch(hkl).label, 'HKL grid');
  assert.equal(gridSwitch(hkl).name, 'HKL grid');
  // Its tooltip holds for projected axes such as [H,H,0] too: it names the axes' values, not H, K and L.
  assert.match(gridSwitch(hkl).title, /integer values of each slice's axes/);
  assert.doesNotMatch(gridSwitch(hkl).title, /H, K and L/);
  // r.l.u. without a frame counts; one axis in Å⁻¹ or a real-space axis does not.
  assert.equal(gridSwitch([{ units: 'rlu' }, { units: 'r.l.u.' }, { units: 'r.l.u.' }]).label, 'HKL grid');
  const q = [{ frame: 'QSample', units: 'Å⁻¹' }, { frame: 'QSample', units: 'Å⁻¹' }, { frame: 'QSample', units: 'Å⁻¹' }];
  assert.equal(gridSwitch(q).label, 'Integer grid');
  assert.equal(gridSwitch(q).name, 'integer grid');
  assert.equal(gridSwitch([...hkl.slice(0, 2), { units: 'Å' }]).label, 'Integer grid');
  assert.equal(gridSwitch([]).label, 'Integer grid');
});

test('a card folds only after processing that was applied without a warning', () => {
  assert.equal(foldsWhenApplied(true, 'note'), true);
  assert.equal(foldsWhenApplied(true, 'note warn'), false);
  assert.equal(foldsWhenApplied(true, 'note error'), false);
  // Nothing applied: a request that failed validation, a manual Apply, a cleared mask.
  assert.equal(foldsWhenApplied(false, 'note'), false);
  assert.equal(foldsWhenApplied(null, 'note'), false);
});

test('header details wrap by row and never flip back while slicing', () => {
  // One view that needs the room wraps its whole row.
  assert.equal(rowWraps([false, true, false], false, false), true);
  assert.equal(rowWraps([false, false, false], false, false), false);
  // A wrapped row stays wrapped while its details change (it is not measured again) …
  assert.equal(rowWraps([], true, false), true);
  // … until its width or what it shows changes.
  assert.equal(rowWraps([false, false], true, true), false);
  assert.equal(rowWraps([true, false], true, true), true);
});
