// The whole chain on a local volume that is not in the repository: skipped unless
// NEXUS_PRIVATE_VOLUME (a .nxs path), NEXUS_PRIVATE_FORMULA, NEXUS_PRIVATE_Z (formula units in the
// file's cell) and optionally NEXUS_PRIVATE_LAUE (a Laue class) are set. It checks that the chain
// runs and is self-consistent, and that the spike guard is quiet once the coverage edge and the
// symmetry outliers are masked (and, with NEXUS_PRIVATE_EXPECT_SPIKES=1, that it warns before);
// it pins no numbers of the data.
import assert from 'node:assert/strict';
import test from 'node:test';

import { callTool, Workspace } from '../agent/index.js';

const path = process.env.NEXUS_PRIVATE_VOLUME;

test('a local volume reduces to S(Q) and G(r) with consistent coefficients', { skip: !path && 'NEXUS_PRIVATE_VOLUME is not set' }, async () => {
  const ws = new Workspace(), ctx = { workspace: ws };
  const call = async (name, args) => {
    const r = await callTool(name, args, ctx);
    assert.ok(r.ok, r.error);
    return r.value;
  };
  await call('open_volume', { path, id: 'v' });
  if (process.env.NEXUS_PRIVATE_LAUE) await call('set_symmetry', { volume_id: 'v', laue_class: process.env.NEXUS_PRIVATE_LAUE });
  const t0 = performance.now();
  const r = await call('pair_distribution', { volume_id: 'v', formula: process.env.NEXUS_PRIVATE_FORMULA, z: Number(process.env.NEXUS_PRIVATE_Z ?? 1), bins: '0.02', limit: 5000 });
  assert.ok(performance.now() - t0 < 300000, 'over 5 minutes');
  assert.ok(Math.abs(r.composition.faber_ziman.reduce((s, w) => s + w.weight, 0) - 1) < 1e-12);
  assert.equal(r.rho0_note, undefined, `ρ₀ ${r.rho0}: ${r.rho0_note}`);
  assert.ok(r.q_window.max > r.q_window.min + 5, 'a Q window of at least 5 Å⁻¹');
  assert.ok(r.s_q.every((p) => Number.isFinite(p.s)) && r.g_r.every((p) => Number.isFinite(p.G)));
  if (process.env.NEXUS_PRIVATE_EXPECT_SPIKES === '1') assert.ok(r.voxel_spikes.warning, 'the unmasked volume should warn of hot voxels');
  await call('build_mask', { volume_id: 'v', edge_radius: 1, outlier_k: 5 });
  const masked = await call('pair_distribution', { volume_id: 'v', formula: process.env.NEXUS_PRIVATE_FORMULA, z: Number(process.env.NEXUS_PRIVATE_Z ?? 1), bins: '0.02', limit: 100 });
  assert.equal(masked.voxel_spikes.warning, undefined, `masked: median share ${masked.voxel_spikes.median_single_voxel_share}`);
});
