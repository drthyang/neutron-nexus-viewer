import assert from 'node:assert/strict';
import test from 'node:test';

// A minimal DOM for pdf-ui.js: the settings' fields and switches, by id.
function fakeDocument(values) {
  const elements = new Map();
  const make = (id) => ({
    id, value: values[id] ?? '', checked: false, hidden: false, dataset: { value: values[id] ?? '' },
    addEventListener() {}, closest: () => ({ hidden: false }), querySelectorAll: () => [], querySelector: () => null,
  });
  return { getElementById: (id) => (elements.has(id) ? elements.get(id) : elements.set(id, make(id)).get(id)) };
}

const edges = Float64Array.from({ length: 21 }, (_, i) => 0.5 * i);
const iq = (share) => ({ edges, intensity: new Float64Array(20).fill(1), sigma: new Float64Array(20).fill(0.01),
  coverage: new Float64Array(20).fill(1), voxels: new Float64Array(20).fill(10), top: new Float64Array(20).fill(share) });

test('each dataset is reduced with its own cell: B\'s ρ₀ is not A\'s', async () => {
  // Review of #20 (P3): the UI gave every dataset A's cell, so B's ρ₀ was A's.
  globalThis.document = fakeDocument({ 'ts-formula': 'Ni', 'ts-z': '4', 'ts-radiation': 'neutron', 'ts-mode': 'absolute', 'ts-self': 'total', 'ts-rpoly': '0' });
  const { setupTotalScattering } = await import('../js/pdf-ui.js');
  const cellA = { a: 3.5, b: 3.5, c: 3.5, alpha: 90, beta: 90, gamma: 90 }, cellB = { ...cellA, a: 3.6, b: 3.6, c: 3.6 };
  const ts = setupTotalScattering({ lattice: () => cellA, changed() {} });
  const window = { qmin: 1, qmax: 9.5 };
  const a = ts.reduce(iq(0.01), window, cellA), b = ts.reduce(iq(0.01), window, cellB);
  assert.ok(Math.abs(a.rho0 - 4 / 3.5 ** 3) < 1e-12, `A: ${a.rho0}`);
  assert.ok(Math.abs(b.rho0 - 4 / 3.6 ** 3) < 1e-12, `B: ${b.rho0}`);
  // A dataset without a cell has no ρ₀ from A's.
  assert.equal(ts.reduce(iq(0.01), window, null).rho0, null);
});

test('the hot-voxel caption checks every dataset and names the ones that warn', async () => {
  // Review of #20 (P3): the caption checked A only.
  const { spikeCaption } = await import('../js/pdf.js');
  assert.equal(spikeCaption([['A', iq(0.01)], ['B', iq(0.01)]]), null);
  const one = spikeCaption([['A', iq(0.01)], ['B', iq(0.2)]]);
  assert.equal(one.label, '⚠ hot voxels in B');
  assert.match(one.title, /^B: In half the shells/);
  assert.equal(spikeCaption([['A', iq(0.2)]]).label, '⚠ hot voxels');
  assert.equal(spikeCaption([['A', iq(0.2)], ['B', iq(0.2)]]).label, '⚠ hot voxels in A, B');
});
