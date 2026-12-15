# Method

[← README](../README.md) · [Features](FEATURES.md) · [User guide](USER_GUIDE.md) · [Agent tools](AGENT.md) · [Development](DEVELOPMENT.md)

The pipeline is *measured voxels → mask → symmetry average → slices, line cuts, 3-D view and I(Q)*. Masked and non-finite voxels are held as NaN. Voxels are stored as float32, and sums are accumulated in float64. Slices, line cuts, I(Q), masks and the export use the voxels as measured, with nothing smoothed or interpolated. Two features change the grid: the 3-D view averages blocks of voxels, and reindexing resamples the volume onto a new grid, which smooths it (see [Reindexing](#reindexing-with-a-new-ub)).

## Slices

Each output pixel is the **equal-weight mean of the unique finite, unmasked source voxels** in the slab and all their symmetry equivalents. Symmetry orbits are either identical or disjoint, so the pooled set is the union of the distinct orbits met in the slab column. Each voxel is therefore counted once, including voxels that lie on symmetry elements (their images repeat |stabilizer| times, and sums are divided by that number). Pixels with no contribution are grey.

A slab is the set of bins whose centers lie within thickness/2 (+10⁻⁵) of the slab center.

## Line cuts

A line cut runs from a to b, any line in 3-D: drawn in a slice, and so in that slice's plane, or typed. It is sampled along its dominant axis, the axis it changes most along: point k is centred at a + k·step on that axis (the step defaults to the axis's bin width), and the last point is the one nearest b. A voxel belongs to point k when its centre lies inside a **rod of diameter W** around the line, within W/2 of it in any direction across it, and projects onto the line within step/2 of the point. Distances are measured in reciprocal space, with the Cartesian basis the 3-D view uses (the reciprocal lattice vectors from G\*, with the nominal angles when those are drawn), so the rod is round whatever the lattice. On a slice whose plane holds the line, the band drawn is where the rod meets that plane; on a slice the line crosses at an angle θ to the plane's normal, the rod's section is an ellipse, W across the line's shadow and W / cos θ along it, drawn around the crossing point. The rod replaces the slice's slab: its depth out of the plane is W, whatever the slice's thickness. W is given in Å⁻¹ with 2π with a lattice, and in the axes' unit otherwise.

Each point is then pooled exactly like a slice pixel: the **equal-weight mean of the unique finite, unmasked voxels in the union of the symmetry orbits** of its voxels, each orbit identified by its smallest in-range flat index and each distinct voxel counted once. The pooled voxels are independent measurements, so σ = √(Σσᵥ²)/N over the N voxels pooled, with σᵥ² from `errors_squared` (or `errors`). Drawn ends snap to voxel centres, so a cut along an axis between two voxel centres, with the default step, samples each voxel column once; the agent's `line_cut` slides typed ends along the line to voxel centres of the dominant axis for the same reason (with ends on bin edges, every voxel centre would lie on a boundary between two points and be labelled half a step off). A voxel whose centre projects exactly halfway between two points (as happens on diagonal cuts) goes to the upper one. With other datasets, each is cut along the same line in A's display coordinates, on its own grid.

## Symmetry averaging

Operations are integer 3×3 matrices R acting on reflections, h′ = R·h. Real-space operations W are converted as R = Wᵀ. The generators are closed into a group (at most 48 operations), and two checks guard against mistakes:

- **Grid**: every operation, expressed in the HKL basis of the display axes, must send bin centers onto bin centers. It then becomes an exact integer map i′ = M·i + t on bin indices. Coupled axes need equal bin widths, and rotations other than inversion need a bin centered at the origin.
- **Metric**: the largest change of the reciprocal metric under the operations, max |RᵀG\*R − G\*| / max |G\*|, is reported. Values above 2% trigger a warning. A pseudo-symmetric cell shows a small but non-zero change; for example, 6/mmm changes a slightly distorted hexagonal cell by 0.8%.

Laue-class presets are given as generators in hexagonal axes for the trigonal and hexagonal classes: 1, −1, 2/m (b or c unique), mmm, 4/m, 4/mmm, −3, −3m1, −31m, 6/m, 6/mmm, m−3 and m−3m.

## Masking detector-edge artifacts

Detector edges, and the weak normalization there, leave spuriously high values along the boundaries of the measured region in reciprocal space. The reduced file no longer records which detector pixel a voxel came from, so both masks act on the unsymmetrized volume:

- **Edge erosion** removes measured voxels within *r* voxels (box distance) of an unmeasured voxel. It is a separable dilation of the unmeasured set along each axis.
- **Outlier cut** visits each symmetry orbit with at least 3 valid voxels. Voxels above median + *k*·σ of their orbit are removed, where σ is the larger of the robust spread 1.4826·MAD and the orbit's typical counting error √median(σᵥ²), with σᵥ² from the file's uncertainties (read when the mask is built) or, without them, the counts themselves when every member is a non-negative integer. The floor matters in low-count data: when more than half an orbit's members are equal (zero-count voxels), MAD is 0, and σ = 1.4826·MAD alone would remove every voxel above the median, a quarter of a pure Poisson volume at 0.3 counts per voxel under m−3m. When the floor is 0 too, each voxel is tested against its own σᵥ, so a single bright voxel among empty ones is still removed; without any uncertainty, such an orbit is left alone. The outlier decisions are made on the voxels left after erosion.

In measured volumes, voxels within a voxel or two of a coverage edge are far brighter at the top of their distribution than interior ones. Erosion by one or two voxels removes a sizeable share of the measured voxels, yet the coverage of the symmetrized slices falls only slightly, because symmetry fills most gaps.

The cleaner fix is upstream: mask detector-edge pixels (for example with Mantid's `MaskBTP`) before converting to MD and normalizing.

## 3-D view

The volume is binned by an odd factor chosen so no axis has more than about 64, 100 or 150 blocks. On an axis whose range is symmetric about 0, blocks are aligned to the origin: a block is centred on the bin at 0, or has an edge on a bin edge at 0, so the operations that map the voxels map the blocks onto blocks too. On an axis whose range is not symmetric about 0, blocks start at its first bin; when the operations then do not map the blocks onto blocks (and the volume is binned at all), the 3-D view is drawn unsymmetrized, with a note in the tooltip of its caption. Block sums and counts are pooled over each orbit, and the isosurface of the block means is drawn with surface nets. The default level is the 99.5th percentile of the positive block means. The line cut is drawn as a line, faint where a slice hides it, inside a translucent tube: the rod of voxels it averages.

## Powder average I(Q)

I(Q) is the spherical average of the masked, symmetrized volume. A voxel holds the intensity per unit reciprocal volume in its cell, so the average over the shell Q ≤ |Q| < Q + ΔQ is the **volume-weighted mean of the voxels in the shell that have data**:

I(Q) = Σ_v f_v I_v / Σ_v f_v, with f_v the part of voxel v inside the shell.

- **Coverage.** Equivalently, I(Q) is the intensity integrated over the part of the shell with data, divided by the volume of that part, not by the volume of the whole shell (their ratio is the reported coverage, so I·coverage is the integral over the shell divided by the whole shell's volume). Unmeasured and masked voxels are left out of both sums, not counted as zero, so a partly measured shell has the same expected intensity as a full one, only a larger uncertainty. Summing the shell instead would make I(Q) grow with Q² and with the coverage; dividing by the full shell volume would make it follow the coverage.
- **Symmetry.** An orbit's intensity is the equal-weight mean of its measured members, as in the slices, and every distinct member of the orbit counts with its own |Q| and volume, measured or not, inside the grid or beyond it. Orbits are therefore weighted by their multiplicity. Pooling only the measured voxels would weight each orbit by how many of its members happened to be measured, biasing the average toward the directions measured best: in a shell of three orbits of two voxels under mmm, where one orbit (intensity 100) is measured once and the others (intensity 1) fully, the shell average is (2·100 + 4·1)/6 = 34, where pooling the five measured voxels gives 20.8. Counting members beyond the grid also makes I(Q) independent of the shape of the grid's box.
- **Equal volumes, not inverse variances.** Weights are voxel volumes, as a spherical average requires. Inverse-variance weights would favour low-intensity voxels (σ² grows with the counts) and underestimate shells that contain Bragg peaks.
- **Shared voxels.** Each voxel is split into n³ sub-cells (2³ by default), each binned by its own |Q|, so a voxel is shared between the shells it overlaps. Binning whole voxels by their centres aliases when ΔQ is close to the voxel size: on a full 41³ grid with ΔQ equal to the shortest bin step, the coverage of the shells below 1.8 Å⁻¹ ranges from 0.64 to 1.31 with centres, and stays within 3% of 1 with 2³ sub-cells (the shell at the origin aside).
- **|Q|** = 2π √(hᵀG\*h), with h = Σ_d x_d b_d from the display coordinates x and the axes' basis vectors b (so `[H,H,0]` axes work), and G\* from the file's UB matrix or cell, not the nominal angles used for drawing. Axes in Å⁻¹ (Mantid's Q frames) are taken as Cartesian, with 2π already included.
- **Uncertainties** come from `errors_squared` (Mantid) or `errors` (NeXus standard deviations, squared on reading), read from the file when I(Q) is first computed. The members of an orbit share one mean and are fully correlated, so σ²(Q) = Σ_o c_o² σ_o² / (Σ_o c_o)², with σ_o² = Σ_m σ_m² / n_o² over the orbit's n_o measured members and c_o the orbit's weight in the shell. A shell with a voxel of unknown variance has σ = NaN.
- **Coverage** is reported per shell as the fraction of its volume with data after symmetry, Σ_v f_v V_voxel / (4π/3 ((Q+ΔQ)³ − Q³)). It is close to 1 for a measured shell inside the grid, and falls where shells leave the grid or the measured region, where I(Q) rests on few voxels.

**Shells** are given as Mantid `Rebin` parameters: one step ΔQ between Q min and Q max, or ranges Q₁, Δ₁, Q₂, Δ₂, Q₃ … each with its own step, where a negative step −r makes logarithmic shells, each edge (1 + r) times the previous (ΔQ/Q = r). The edges follow Mantid's rule: a range steps while the next edge plus a quarter step stays within its boundary, then ends at the boundary, so its last shell is 0.25 to 1.25 steps wide. Uniform edges are computed as Q₁ + kΔ, without accumulating rounding. By default ΔQ is the shortest bin step in |Q| (to one significant figure) and the shells run from 0 to the farthest grid corner; logarithmic shells start by default at the shortest bin step. Trailing shells without data are dropped. The coverage of each shell uses its own volume, 4π/3 (Q_hi³ − Q_lo³), and Q is reported at the shell centre, the midpoint of its edges. I(Q) is an angular average; a powder pattern per unit |Q| corresponds to 4πQ²·I(Q). With other datasets, each is reduced on the same shells with its own grid, cell and mask.

## S(Q), F(Q) and G(r)

The I(Q) of the [powder average](#powder-average-iq) is an intensity per unit reciprocal volume, averaged over directions. A powder measures the same orientational average. Normalised per atom, it gives the total-scattering functions in the conventions of the PDF community: Keen, *J. Appl. Cryst.* **34**, 172 (2001); Peterson, Olds, McDonnell & Page, *J. Appl. Cryst.* **54**, 317 (2021); PDFgetX3 (Juhás et al., *J. Appl. Cryst.* **46**, 560, 2013) and PDFgetN3 (*J. Appl. Cryst.* **51**, 1492, 2018).

**Coefficients** (`js/scattering.js`). The atomic fractions c<sub>i</sub> of the formula give ⟨b⟩ = Σc<sub>i</sub>b<sub>i</sub>, ⟨b²⟩ = Σc<sub>i</sub>|b<sub>i</sub>|², and ⟨b<sub>tot</sub>²⟩ = ⟨b²⟩ + Σc<sub>i</sub>σ<sub>inc,i</sub>/4π. The Laue term is L = (⟨b<sub>tot</sub>²⟩ − ⟨b⟩²)/⟨b⟩². The Faber–Ziman weights are W<sub>ij</sub> = (2 − δ<sub>ij</sub>)c<sub>i</sub>c<sub>j</sub>Re(b<sub>i</sub>b<sub>j</sub>*)/⟨b⟩² for i ≤ j, so that S(Q) − 1 = Σ W<sub>ij</sub>[S<sub>ij</sub>(Q) − 1] and ΣW<sub>ij</sub> = 1. ρ₀ is the atoms per cell (formula × Z) divided by the volume of the file's cell. Outside 0.02–0.2 atoms Å⁻³, where nearly all solids lie, a note asks to check Z: the file's cell may be a supercell of the structure's (2a × 2a × 2c needs Z × 8). Neutron b and σ<sub>inc</sub> are the NIST NCNR table of Sears, *Neutron News* **3**(3), 26 (1992) (ncnr.nist.gov/resources/n-lengths, accessed 2026-12-15; b(Mn) = −3.73 fm, as MATERIA uses), copied as printed by `tools/make_neutron_table.py`, with the complex b of absorbing nuclei. Its σ<sub>coh</sub> equals 4π|b|² to the table's rounding in every row except Xe and Eu (2.8% and 2.7%), so ⟨b²⟩ is computed from b; a test checks every row. For X-rays, b becomes f(Q) (Waasmaier & Kirfel 1995, `tools/make_xray_table.py`): ⟨f(Q)⟩² and ⟨f(Q)²⟩ are evaluated per shell, and the weights listed are at Q = 0. Bhatia–Thornton partials are not used: one total pattern cannot separate partials in either form.

**S(Q) and F(Q)** (`js/pdf.js`):

S(Q) = [I(Q)/α − ⟨b<sub>tot</sub>²⟩]/⟨b⟩² + 1,  F(Q) = Q[S(Q) − 1],  σ<sub>S</sub> = σ<sub>I</sub>/(α⟨b⟩²),  σ<sub>F</sub> = Qσ<sub>S</sub>.

- *Absolute*: the volume is in barn sr⁻¹ per atom and α = 1. For X-rays an atom scatters r<sub>e</sub>f(Q), so ⟨b⟩² and ⟨b<sub>tot</sub>²⟩ become r<sub>e</sub>²⟨f(Q)⟩² and r<sub>e</sub>²⟨f(Q)²⟩ (r<sub>e</sub>² = 0.0794 barn), and Compton scattering must already be removed. A test pins it: an ideal gas, I = the self term, gives S(Q) = 1 for neutrons and X-rays.
- *Ad hoc* (default): α is the least-squares fit of α⟨b<sub>tot</sub>²⟩ to I(Q) over the Q window, each shell weighted by its reciprocal volume Q²ΔQ, so that each voxel counts once. With equal weights per shell, the stretch below the first Bragg peak, where S − 1 ≈ −1, pulls α low: 0.84–0.90 on a synthetic Ni crystal, with the G(r) peaks 10–18% high, and the density check does not show it. Weighted by Q², the bias is set by the density sum rule ∫Q²[S(Q) − 1]dQ = −2π²ρ₀, about −6π²ρ₀/Q<sub>max</sub>³: in the test, α is within 1% of the truth for windows from 0.05, 0.5 and 1 Å⁻¹ to 8.7 Å⁻¹, and the largest G within 4%. Then a polynomial Q·P<sub>n</sub>(Q) is fitted to F(Q) and subtracted (PDFgetX3 Eqs. 5–10). n = r<sub>poly</sub>Q<sub>max</sub>/π, and a fractional n averages the fits of degree ⌊n⌋ and ⌈n⌉ by their distance from n. The fit uses a shifted Legendre basis, orthogonalised twice. A background in I(Q) that the polynomial can represent is removed exactly, whatever the scale (a test pins this). Its error stays below about r<sub>poly</sub> in G(r): in the test of an analytic F(Q) to 25 Å⁻¹ with r<sub>poly</sub> = 0.9 Å, the error is 2.6% of the largest G between 1.2 and 1.8 Å, and 1.05% beyond. α is only approximate (15% off there, from the background, whose cubic rise the Q² weights stress), as with PDFgetX3.
- *Enough shells*: the polynomial fits ⌈n⌉ + 1 coefficients and α(Q) adds k, each able to take part of the signal's shape. The ad hoc scale therefore refuses a window with fewer than 4 shells per coefficient: it asks for a wider window, narrower shells, or a smaller r<sub>poly</sub> or k. Otherwise a narrow window can lose all its signal: three shells near 20 Å⁻¹ ask for a degree of 5.8 and leave F(Q) = 0.
- *Smooth scale α(Q)* (ad hoc, degree k > 0; default 0, the single α above): α(Q) = exp P<sub>k</sub>(Q). It takes a slowly varying multiplicative error, such as an I(Q) whose Bragg peaks rise or fall with its background (normalisation, absorption, detector efficiency), which one α and an additive polynomial cannot. P<sub>k</sub> starts from the fit of ln(I/⟨b<sub>tot</sub>²⟩) and is refined by Gauss–Newton on I/(α(Q)⟨b<sub>tot</sub>²⟩) − 1, so that S(Q) − 1 averages to 0 along every polynomial of degree k. The fit of ln I alone is biased where the oscillations are large. In the test, A(Q) = 37 exp(0.16Q − 0.0016Q²) on an analytic F(Q) from 1.2 to 25 Å⁻¹: one α leaves an error of 46% of the largest G, and α(Q) of degree 2 gives the same G(r) as data without A(Q), to 10⁻⁶. Like the polynomial, α(Q) also removes any smooth part of S(Q) − 1 itself, so keep k small.
- *Self term*: ⟨b<sub>tot</sub>²⟩ (Peterson et al., PyStoG) or the coherent ⟨b²⟩ (PDFgetN3 Eq. 5). With *Ad hoc* the choice scales S(Q) − 1 by their ratio.
- *Window*: the shells whose centres lie in [Q<sub>min</sub>, Q<sub>max</sub>]. The default starts at the first shell above the one holding Q = 0 with coverage ≥ ½, and ends at the first shell after it with coverage < ½.

**G(r)**: G(r) = (2/π) Σ<sub>k</sub> F<sub>k</sub> M(Q<sub>k</sub>) sin(Q<sub>k</sub>r) ΔQ<sub>k</sub> over the window's shells. This is the midpoint rule, the right one for shell means: a shell already averages F over its width, and that damps G(r) by about sinc(ΔQ·r/2), as any binning does, so keep r well below π/ΔQ. M = 1 by default, or Lorch's sin(πQ/Q<sub>max</sub>)/(πQ/Q<sub>max</sub>) with Q<sub>max</sub> the top edge of the last shell. A shell without data inside the window (all its voxels masked or unmeasured) is left out of the sum, as the Q beyond the window's ends is: F counts as 0 there. Interpolating F across the gap would invent any Bragg peak it holds. Either way G(r) changes (three missing shells moved it by 2.4% of its largest value in a review test), so the result, the options, the file header and the agent tool name the gap. σ<sub>G</sub>(r) = (2/π)[Σ(σ<sub>F,k</sub>M<sub>k</sub> sin(Q<sub>k</sub>r) ΔQ<sub>k</sub>)²]<sup>½</sup>, taking the shells as independent (shells that share split voxels are slightly correlated). Conversions, for the agent tool's files: g = 1 + G/(4πρ₀r), G<sub>K</sub> = ⟨b⟩²(g − 1), D = ⟨b⟩²G, T = D + 4πρ₀r⟨b⟩², R = rG + 4πρ₀r² (G<sub>K</sub>, D, T in barn units as Keen's; for X-rays ⟨b⟩² = r<sub>e</sub>²⟨f(0)⟩²).

**Hot voxels (the spike guard).** A shell mean weights each voxel by its volume, so a single voxel far above the rest can carry a shell and look like a powder ring. This happens where a reduction's normalisation blows up at the edge of the measured region. `powderAverage()` therefore also returns, per shell, the largest share of its summed intensity that one voxel gives (`top`). The I(Q) values are unchanged. The guard takes the median of that share over the Q window, measured with 0.02 Å⁻¹ shells:
- clean volumes: 0.003–0.018 (a synthetic crystal, the examples, and a single-crystal TOPAZ volume with its coverage edge and symmetry outliers masked);
- two TOPAZ volumes without the mask: 0.10–0.12. There, 0.006% of the voxels carried 45% of the summed intensity, and the "rings" were 1–4 voxels each.

Above 0.04 the view's caption says *⚠ hot voxels*, the I(Q) options and the file headers give a warning, and the agent tool reports it (`voxel_spikes`). The warning suggests the mask's edge erosion (1–2) and outlier cut before S(Q). Shells where one voxel gives over a quarter are listed in a note. A sharp Bragg peak can do that too: in the masked TOPAZ volume, 00l on the 6-fold axis fills two narrow shells. A hot voxel inside the measured region can also do it; the edge mask alone left a dozen such shells, and the outlier cut (k = 5) removed them.

The guard also warns for a single shell where one voxel gives **over 5%** of the intensity and stands **20 times or more above its brightest measured neighbour**. A Bragg peak spans a few voxels, while a hot voxel stands alone. The share is low because one voxel 1000 times its neighbours gives only a fifth of a shell of 3 000 voxels, yet raises its mean by a third (a test case; with the earlier ¼ it was silent). The thresholds come from measurements:
- the 00l peak: 5.1;
- the hot voxels of the two unmasked volumes: median 209 and 529, up to 6×10⁵;
- one voxel of 10⁶ in a flat volume (a test case): 10⁶. It raises its shell's mean from 1 to about 4 000 while the median share stays 0.005.

With the 5% share, no shell of the two hexagonal TOPAZ volumes masked with 6/mmm stands 20 times above its neighbours, and the examples stand at most 1.5. A third volume in a monoclinic setting, masked with only 2/m, keeps two isolated hot voxels (hundreds of times their neighbours, over a quarter of their shells) that warned before this change too: an outlier cut with four equivalents removes less. Hot voxels in clusters stand lower (down to 0.3) and are left to the median rule. A Bragg peak narrower than a voxel can also stand alone. The warning says so: check the listed |Q| against the reflections.

**Density check**: the least-squares slope of G(r) through the origin, from max(r<sub>poly</sub>, 0.5 Å) to 90% of where G first turns positive, divided by −4πρ₀. It is 1 when the scale is right.

**What a single-crystal volume can and cannot give.** Where symmetry makes the coverage near 1, the shell mean is the powder average, Bragg and diffuse together, with no preferred orientation. Not corrected: the absolute scale, multiple scattering, absorption, inelasticity (Placzek), extinction of strong Bragg peaks (stronger in a crystal than in a fine powder, so peaks are low relative to the diffuse scattering), detector saturation, coverage gaps that drop whole reflections, and magnetic scattering (its form factor is not b). Only smooth errors are absorbed by the ad hoc polynomial. With the Bragg peaks masked, the transform is that of the diffuse scattering alone, not G(r). The grid and shells set the resolution: the voxel size acts in G(r) like a Q<sub>damp</sub>.

**Validation** (`tests/pdf.test.js`, `tests/scattering.test.js`):

- Peterson et al.'s Table 10 (⟨b<sub>tot</sub>²⟩, ⟨b⟩², L for MnO and Ar) is reproduced from their Table 9 lengths, and their Table 11 weights with signs.
- The X-ray form factors match xraydb.
- The transform of an analytic pair is exact to 10⁻⁵.
- A finite window and the Lorch function match Simpson quadrature to 2·10⁻⁴.
- A synthetic rock-salt crystal on a 241³ HKL grid (Gaussian Bragg peaks, Debye–Waller and self terms) goes through the viewer's powder average and the absolute normalisation. Its S(Q) is exact (10⁻³) away from Bragg peaks. Its G(r) matches a reference that never calls the transform: the model's pairs summed in real space, times the real-space envelope of the Gaussian Bragg broadening, transformed to F(Q) and back over the same window by direct quadrature. It agrees within 1.2% of the largest G, converging with the voxel size (3.3% at 1/16 r.l.u.).

## Comparing datasets

Each further dataset (B, C, D) is read by its own worker and processed independently with the same settings. When its axes are A's in another order (matched by name), its volume is transposed to A's order as it is read, so all share the display axes: the symmetry operations are converted to index maps on its grid, and the mask is built from its own data with the same erosion radius and outlier cut. Nothing is interpolated between grids. Each view draws the slices on A's axes and lattice geometry, each clipped to its part of the visible window [u₀, u₁] × [v₀, v₁]:

- **Two datasets**: the two triangles on either side of the view's diagonal, from (u₀, v₁) to (u₁, v₀). A point is in B's half when (u − u₀)/(u₁ − u₀) + (v − v₀)/(v₁ − v₀) > 1.
- **Three or four**: the quadrants about the window's center (u_m, v_m) = ((u₀ + u₁)/2, (v₀ + v₁)/2), cut along the plot axes, so on oblique axes they are parallelograms. A point belongs to A when u < u_m and v < v_m, to B when u ≥ u_m and v < v_m, to C when u < u_m and v ≥ v_m, and to D otherwise.

All datasets are colored on one scale by default, and *Auto* takes its percentiles over the values of all their slices pooled. With own color ranges, dataset k is colored with its own limits and softening, and *Auto* takes them from its slices alone, as for a single dataset; the colormap and the scale function stay shared. Equal colors then mean equal intensity only within a dataset.

I(Q) and line cuts of every dataset use A's shells or A's line in display coordinates, each on its own grid.

## Reindexing with a new UB

Both UB matrices map indices to the same Q in the sample frame (Mantid's convention, no 2π): Q = UB·h = UB′·h′, so h′ = T·h with T = UB′⁻¹·UB. An ISAW UB file holds the transpose of the UB in ISAW's frame (x along the beam, z up). As Mantid's `LoadIsawUB` does, it is transposed and its rows are cycled into Mantid's frame (z along the beam, y up): row i of UB′ is row (i + 1) mod 3 of the ISAW UB. A display coordinate u of A (h = W·u, with the axes' basis vectors as the columns of W) is at h′ = T·W·u. The dialog reports the nearest integer matrix N and, when it is a change of setting, the rotation angle of the polar factor of UB′·N·UB⁻¹, the misorientation between the two UBs in one setting.

The new grid has voxel centres at integer multiples of each voxel size and covers the bounding box, in h′, of the measured voxels' centres padded by half a voxel's extent. The default voxel along new axis i is the step that moves one old voxel, s = 1/‖(M_di/Δ_d)_d‖ with M = (T·W)⁻¹ and old bin widths Δ_d, rounded to the nearest 1/n (n = 1, 2, 4, 5, 8, 10, 16, 20, 25, …) or an old bin width that divides 1.

Each new voxel is the equal-weight mean of n³ sub-samples on a regular grid inside it, each taking the value of the old voxel it falls in (u = M·h′). Unmeasured old voxels are left out, and a new voxel without a measured sub-sample is unmeasured. This approximates the overlap-weighted mean of the old voxels; the default n puts about two sub-samples along each old voxel the new one spans (1 to 5 per axis). When n_k of the N measured sub-samples fall in old voxel k, σ² = Σ_k n_k² σ_k² / N²: an old voxel sampled several times is one correlated value, so resampling onto the same grid returns σ² unchanged. Resampling smooths: on the example in the orthohexagonal setting with 3³ sub-samples, peaks are about 9% lower than the old voxel at their centre. The result is written in the layout of Mantid's `SaveMD` by the Rigaku reduction's writer, with `num_events` = the measured sub-samples per voxel.

`tests/reindex.test.js` checks that the parser reproduces a hand-derived orthorhombic UB in both frames and round-trips Mantid's layout; that the same UB returns the volume voxel by voxel, with σ² unchanged, for 1, 2 and 3 sub-samples per axis, also with the UB read from an 8-decimal ISAW file; that a 90° relabelling (h′ = k, k′ = −h) moves every measured voxel to its new indices; that a NEBULA3D volume stored with L first comes out as H, K, L; that a 2× coarser grid gives the mean of the old voxels it holds and Σσ²/N², with gaps; that the misorientation angle recovers an applied 0.3° rotation; and that a written file reads back with its grid, UB, values and σ². On the example reindexed into the orthohexagonal setting (h′ = h, k′ = h + 2k), the l′ = 0 points with h′ + k′ odd have a median intensity of 50, the background, against 1083 for h′ + k′ even: the C-centring extinction of that cell.

## Refining the UB

The volume's coordinates were computed with its UB, so a peak found at indices h_obs was measured at Q = UB·h_obs (Mantid's convention, no 2π), whatever error UB has. The refinement fits UB′ = R·U₀·B(p) to these Q: U₀ is the orientation of UB (its polar factor), R a small rotation (three angles), and B the Busing–Levy matrix of the cell, whose free parameters p are those of the crystal system (equal lengths and angles start from their mean). The volume is used as measured, without the mask or symmetry.

**Peaks.** Local maxima over their 26 neighbours above the median plus k = 10 times the robust spread (1.4826 × MAD) of the measured voxels, both from a sample of about 10⁶, are taken strongest first, up to 500. Each is centred in a box of ±R voxels that must be all measured (next to a coverage gap, the bright voxels detector edges leave would bias it), and is dropped when a stronger peak's centre lies within 2R − 1 voxels of its maximum or of its own centre (two maxima of one broad peak). The background is a plane: the median of the box's surface, sloped along each axis by the difference of the medians of the two opposite faces. The centre is the intensity-weighted mean, above that plane and with negative weights dropped, over a window of ±(R − 1) voxels centred on the estimate itself, each voxel weighted by its overlap with the window, repeated until it moves less than 10⁻⁴ voxel. Both choices remove a bias:
- A window that follows the estimate is symmetric about a symmetric peak's centre. A box fixed on the voxels cuts a broad peak unevenly and pulls its centre towards the voxel grid, and so towards the old UB: on the synthetic crystal below, c came out 45 ppm too close to its old value.
- A level background leaves the slope of diffuse scattering under the peak and pulls its centre towards low |Q|: on the 10 K example, a came out 105 ppm too long.

R defaults to 1 + 2 × the largest half width at half maximum along an axis, rounded up and kept within 3 to 12 voxels: the median over the 25 strongest maxima at least 10 voxels apart and clear of coverage gaps.

**Fit.** The peaks within the tolerance of integer indices h (not 000), at least 6 and not all in one plane, are fitted by Levenberg–Marquardt to Σ|UB′·h − Q|², with residuals in units of a voxel (the geometric mean of the voxel's edges in Q) and a soft-L1 loss beyond one voxel. The peaks are then indexed with the result, leaving out those whose residual exceeds five times the median one (and half a voxel), such as a twin, a powder ring or a spurion, and fitted again until the set of peaks used stays, at most six times. The standard uncertainties come from the covariance of the parameters, s²·(JᵀWJ)⁻¹ with s² the weighted residual variance, propagated to the cell and its volume through their gradients. They describe the scatter of the peaks about the fit only, not the calibration of the reduction (detector distance, flight paths, wavelength), which scales Q and so every cell refined from the volume. The refined UB goes to the reindexing above, which writes its uncertainties as Mantid's `unit_cell_*_error`, or to an ISAW UB file in `SaveIsawUB`'s layout (the transposed UB in ISAW's frame, the cell and its volume, and their uncertainties).

`tests/ub-refine.test.js` bins a hexagonal crystal (a = 4.2, c = 6.8 Å; Gaussian peaks about 1 voxel wide in-plane and 2 along L on 0.05 r.l.u. voxels) with a UB whose lengths are 0.2–0.4% off and angles 0.2–0.4° off, turned by 0.4°. The hexagonal refinement recovers a within 5 × 10⁻⁵ Å, c within 10⁻⁴ Å and every UB element within 10⁻⁵ Å⁻¹, with and without noise (with noise, a = 4.20002(2) and c = 6.80001(9) Å); the triclinic one recovers the lengths within 10⁻⁴ Å and the angles within 0.002°. Peaks moved 0.08 r.l.u. off the lattice are left out by their residual. On the 10 K example, whose UB is the one it was generated with, the hexagonal refinement gives a = 4.20003(2) and c = 6.80005(7) Å. The tests also check the suggested systems, the refusal of a system the cell does not fit, the s.u. notation, and that an ISAW UB file and a Mantid file keep the uncertainties.

Its limits, found on the same data:
- Peaks narrower than a voxel lock towards voxel centres: with peaks half as wide, the synthetic cell came out about 10⁻⁴ off.
- Strong diffuse scattering that is not a plane under the peaks biases them: on the 300 K example, with thermal diffuse halos and short-range-order rods, a = 4.19979(3) Å, 50 ppm short.
- In a volume symmetrized with a UB that was off, each peak is split into the images of its equivalents: there the peaks used did not settle, and the cell depended on the box size.

## Export for NEBULA3D

The export writes the input NEBULA3D's 3D-ΔPDF pipeline expects, as NEBULA3D writes its own volumes: a Mantid `MDHistoWorkspace` in the layout of `SaveMD` (so Mantid and other NeXus readers open it; see the Rigaku reduction's *File* below for its HDF5 types) with the volume in (H, K, L) C order (D2 = H, D1 = K, D0 = L), and in NEBULA3D's `nebula3d` group the exact bin centres and `ub_matrix` = 2π × the file's orientation matrix, or 2π × the Cholesky factor of G\* when the file has only a cell (only the metric matters for \|Q\| and the real-space axes); the oriented lattice holds that UB without 2π. NEBULA3D's ΔPDF is an FFT that takes the centre of bin n//2 of each axis as Q = 0, so each axis needs a bin centred at 0 and is padded to an odd grid symmetric about it. A grid split at a bin edge is refused: its bin n//2 is centred at +w/2, which would shift the origin by half a bin and multiply the ΔPDF by cos(π·w·x) (on a 40-bin H axis from −2 to 2, P(3, 0, 0) would come out at 0.59 of its value). Resampling it would smooth the data, so the message gives the binning to reduce with instead: the edges moved by half a bin (−2.05 to 2.05 in 41 bins). Every voxel of the padded grid receives the equal-weight mean of the valid source voxels in its orbit, so the exported volume agrees with one-bin slices voxel by voxel (a test checks this for several Laue classes) and symmetry fills the padding. Orbits without a valid voxel are written as 0 and masked (Mantid's `mask`, 1 = masked, and `num_events` 0), holes NEBULA3D backfills. `errors_squared` is the variance of that mean, (Σσᵥ²)/n² over the orbit's n distinct valid voxels, from the file's uncertainties (members of unknown variance are left out; an orbit with none known gets \|mean\|), and 0 where masked. A file without uncertainties gets \|data\|, the √\|data\| NEBULA3D takes as σ, which depends on the arbitrary scale of normalized data; the `nebula3d` group's `sigma` attribute (`measured` or `sqrt_intensity`) and `uncertainties` attribute say which applies, and the viewer does not take an estimated σ for uncertainties when it opens such a file. Loaded in NEBULA3D, the example gives \|Q(100)\| = 1.7274 Å⁻¹ and \|Q(001)\| = 0.9240 Å⁻¹, as the cell requires, with equal intensity at 6/mmm-equivalent peaks.

## Rigaku reduction

**Reduce Rigaku XRD…** turns the raw frames of a Rigaku Oxford Diffraction (CrysAlisPro) single-crystal experiment into an HKL volume, in a worker (`js/rigaku-worker.js`, `js/rigaku-format.js`, `js/rigaku-geometry.js`, `js/rigaku-reduce.js`). It reads every frame three times and never holds more than a few detector-sized arrays and the output grid.

**Inputs.** Files are found by name from the frames' experiment stem:
- the main-series frames `<stem>_<run>_<frame>.rod_img`; `pre_*` screening runs are listed but not used;
- `<stem>.par`, for the monochromator;
- `<stem>_cracker.par` and `expinfo/<stem>_crystal.ini`, for the orientation matrices and the Laue class;
- `expinfo/<stem>_datacoll.ini`, for the temperature.

**Frames.** The header ("OD SAPPHIRE", offsets as in FabIO and dxtbx) gives the scan, the goniometer angles and zero corrections, the exposure, the wavelength and the detector model. The TY6-compressed pixels are decoded as in dxtbx's `FormatROD`. Every decoded frame must reproduce the min, max, mean and standard deviation that the instrument software stored in its header, or the reduction stops. The stored counts carry no dark, flat-field or geometric correction (header `Unwarping` = 0, flood `NONE`).

**Geometry.** The conventions are those of dxtbx:
- *Laboratory frame:* the beam travels along −Z, +Y is along −ω, and rotations are right-handed.
- *Goniometer:* x_lab = R(ω) R(κ) R(φ) x_C, with ω and φ about (0, −1, 0) and κ about (0, −cos α, sin α).
- *Detector:* R_det = R(−Y, 2θ_arm) R(−X, d₂) R(Z, d₁); pixel (i, j) lies at R_det[(i − x₀)p, (j − y₀)p, −D].
- *Zero corrections:* the header's software zero corrections are added to the motor angles; on the XtaLAB mini II, ω gets +90°.
- *UB frame:* the CrysAlis UB includes the wavelength (|UB·h| = λ/d) and is expressed in its own frame e₁ = +Z, e₂ = +X, e₃ = +Y.
- *Indices:* hkl = UB⁻¹ M x_C, with M = [[0,0,1],[1,0,0],[0,1,0]] and x = s − s₀ (no 2π).

These choices were fixed empirically. For two XtaLAB mini II data sets (10 runs each, κ = 54°, ten φ settings), all 4,608 and 6,144 combinations of axis permutation, ω zero offset and rotation senses were scored by the fraction of independently found peaks that index to integers. Only this one indexes all runs: 99.9 % of 815 peaks on one data set, against a median of 1 % for the other combinations. It is exact up to Friedel inversion, which a centrosymmetric Laue class cannot distinguish.

**Detector mask.** Built from the per-pixel sum over all frames:
- the outer border;
- chip-boundary triplets, where a row or column deviates by more than 8 % from a 15-line median trend; on a 775 × 385 HyPix-3000, its known boundaries (columns 96, 193, 290, 387, 484, 581, 678 and row 192, each ± 1) are always included, because their contrast varies between data sets;
- the beamstop umbra: pixels below 20 % of a 41-pixel median level, in components of at least 50 px, dilated by 3;
- its penumbra: pixels connected to the umbra and below 75 % of a 61-pixel 90th-percentile level, at most 26 px from the umbra, dilated by 2;
- pixels that never counted.

**Bragg peaks.** A pixel is strong when it has ≥ 8 counts and ≥ b + 6√(b+1), where b is the pixel's mean over its run. Strong pixels are joined across their 4 neighbours and the same pixel in the next frame. Components with ≥ 4 voxels and ≥ 150 net counts are kept, at net-weighted centroids, with frame midpoints for the scan angle. Peaks touching the mask are left out.

**Refinement.** The starting UB is whichever of the CrysAlis matrices indexes most peaks (within 0.1). The cell is constrained by the crystal system of the Laue class, when the starting cell fits it. The fit is Levenberg–Marquardt with a soft-L1 loss on detector x, y (pixels) and scan angle (0.1° weighted as 1 pixel), in three stages:
- **L3:** orientation, cell, beam centre, in-plane detector rotation d₁, and the scan-axis zero.
- **L6:** adds the crystal's offset from the rotation centre and the κ zero.
- **L10:** the goniometer is fixed, and each run gets its own small orientation correction relative to the run with most peaks. A run whose angular rms stays above max(0.15°, 2 × median) gets a piecewise-linear drift with 6 knots instead.

d₂ stays at the header value: it is degenerate with the beam centre. The detector distance stays at the header's calibrated value too. The peaks fix only the ratio of cell to distance, so refining the distance moves the absolute cell scale without improving the fit. On one data set it changed the rms by 0.01 px and the HKL map by at most 0.006 r.l.u., but changed a by 0.12 %.

**Parallel workers.** With more than two CPU cores, the frames of each pass are spread over Web Workers (one per core, leaving one free). The result is bit-identical to a serial run:
- pass 1 sums integer counts, which is exact in any order;
- pass 2 gives each worker whole runs, so the peak search is unchanged;
- in pass 3 the workers compute each pixel's voxels and contributions. One thread adds them frame by frame, grouped by blocks of 4,096 voxels with a stable sort, so every voxel receives the same terms in the same order as in a serial run. Floating-point sums depend on that order, so the order is kept.

Where workers cannot start, the reduction runs serially with the same result.

**Gridding.** Each unmasked pixel of each frame is split into n equal sub-steps of the frame's rotation (default 5). The shutterless frame integrates continuously, so its counts are shared equally among the sub-steps, and each sub-sample goes to the voxel containing it. The crystal offset is evaluated at the frame midpoint. Per voxel:
- S = Σ f·c (counts);
- E2 = Σ f²·c, where f is a pixel-frame's share in the voxel, summed over its sub-samples before squaring, so split counts are not counted as independent;
- W = Σ f·t·w_p, the normalization weight;
- N, the number of pixel-frames.

The signal is S/W with errors² = E2/W². The weight w_p is either 1 (*exposure only*: counts per second per pixel), or ΔΩ_p·P_p/Ω_ref (*solid angle + polarization*), where:
- ΔΩ_p = p² cos α / r² is the pixel's solid angle;
- P_p is the polarization factor of the graphite-monochromated beam, [(1 − s_σ²) + cos²2θ_m (1 − s_π²)]/(1 + cos²2θ_m), with σ perpendicular to the monochromator plane given in the `.par`, or (1 + cos²2θ)/2 without a monochromator;
- Ω_ref = (p/D)².

Signal values are voxel averages of a continuous-scattering estimate, so diffuse scattering needs no Lorentz factor; Bragg-peak voxels are not integrated intensities. Absorption and symmetry averaging are not applied. An absorption correction needs a crystal shape, which CrysAlis files usually lack.

**Measured background (optional).** Following the standard practice of measuring the background and subtracting it pixel by pixel (Juul, Støckler & Iversen 2025, *Acta Cryst.* A81; Koch et al. 2021, *Acta Cryst.* A77, 611, §4.1; mdx2), with one of two kinds of background:
- *Rotation scan (empty mount):* the mount without the crystal, scanned with the experiment's runs. Use this when part of the background moves with the goniometer. In one data set the near-beam rate rose 30–60 % over a ~50° range of ω in every run, where the pin pointed most nearly along the beam.
  - Each sample run uses the background run with the same scan axis and fixed angles (κ and φ for ω scans, within 0.01°). A run without a match is refused.
  - The background run's frames are binned in the scan angle (5° by default). For each bin and pixel, rate = Σ counts / Σ exposure, placed at the exposure-weighted mean angle.
  - Each sample frame takes the rate interpolated linearly to its mid angle, held at the end bins. mdx2 interpolates its binned background image series the same way.
- *Static (air only):* frames with the crystal and its mount out of the beam. For each pixel, rate = Σ counts / Σ exposure over all frames.

Both kinds:
- *Checks:* every background frame is decoded and checked like the experiment's. Its detector size, binning, pixel size, distance, 2θ arm and wavelength must match, or it is refused.
- *Normalization:* a sample pixel-frame receives rate × that frame's exposure, shared over its sub-steps like its counts and accumulated separately as B. The raw counts S stay as measured, and signal = (S − s·B)/W. The background is therefore subtracted as counts, before the solid-angle and polarization correction.
- *Scale s:* 1 by default. A value below 1 is the ad hoc correction for over-subtraction next to the beam, where a crystal attenuates the beam that scatters from the air behind it.
- *Errors:* σ² = (Poisson variance of the measured counts + s² · Var B) / W². A background rate (one pixel in one bin) is counts / exposure, with variance counts / exposure². Every sample frame that interpolates its bin shares it, so its error is not independent from frame to frame: while a pixel stays in one voxel, its terms on the same rate are summed before squaring, as split counts are. A pixel that leaves a voxel and comes back later starts an independent sum. mdx2 leaves this error out; the report gives its median relative size per pixel and bin.
- *What it does not remove:* fluorescence and Compton scattering from the sample.

The file records the background frames, exposure and scale in a log.

**Isotropic background estimated from the frames (optional).** For a Kapton mount and air without an empty-mount scan. Their scattering is isotropic about the beam, so it depends only on 2θ, while the amount of mount in the beam changes with ω. It is estimated from the experiment's own frames, in a pass before the gridding:
- *Rings:* each unmasked pixel is assigned to a ring of 2θ seen from the goniometer centre. The rings are two pixels wide by default (2 · atan(pixel / distance)).
- *Bins:* per run, the frames are summed in bins of the scan angle (5° by default), giving each pixel its counts C and normalization weight W (solid angle × polarization × exposure, as in the volume).
- *Level:* in each ring and bin, L = Σ C / Σ W over the pixels kept by iterative clipping of z = (C − L·W) / √(L·W). Pixels above 2.5 s (Bragg peaks, diffuse features) or below −3 s (shadows, such as the pin's) are left out, s being the rms z of the kept pixels. The first pass starts from the median level and 1.4826 × the median |z|. Rings with fewer than 30 pixels kept take a level interpolated from their neighbours.
- *Background:* a pixel-frame gets the level interpolated linearly in 2θ between ring centres and in the scan angle between bin centres, × its solid angle × polarization × exposure. It is accumulated as B and subtracted like a measured background, with the same *Scale*.
- *Errors:* the levels' own error is not propagated. Each averages a ring's pixels over a bin's frames, so it adds about the voxel's share of those pixel-frames (typically under 10⁻³) to the Poisson variance.
- *What it removes:* everything isotropic. That is the Kapton mount and air, but also Compton scattering, fluorescence and the isotropic part of the sample's own scattering, which lowers I(Q). Part of a broad diffuse feature that is less than about 2.5 σ above the ring's level stays in the estimate. A reference Kapton profile, scaled per frame, would remove the mount alone.

The report gives the level against 2θ, each bin's level relative to it, and the fraction of pixels kept.

**Grid and output.**
- *Indices:* the output cell is a transformation T of the refined cell. Each row of T gives an output basis vector in units of a, b, c (a′ᵢ = Σⱼ Tᵢⱼ aⱼ), and the output indices are T · (h, k, l). Entries may be fractions. The determinant must be positive, so the cell stays right-handed and its orientation is a proper rotation for Mantid. Presets:
  - identity;
  - 2 × 2 × 2, the doubled cell of many neutron reductions;
  - orthohexagonal (a′ = a, b′ = a + 2b, c′ = c), for hexagonal cells;
  - *Match dataset A*, n × identity with n from A's cell, and voxel centres on A's.

  The file stores the transformed cell and UB, and T in a log.
- *Extent:* the default range is everything the detector reaches.
- *File:* the result is written in the layout of Mantid's `SaveMD` (version 2): `signal`, `errors_squared`, `num_events` (pixel-frames) and `mask` in (L, K, H) order with `axes = D2:D1:D0`, HKL dimensions, and the oriented lattice and UB under `experiment0`. The reduction report is stored as a log. Every group, dataset and attribute has the HDF5 type of a file `SaveMD` wrote (the oldest file format, ASCII text), except that text outside ASCII, such as a file name in a log, is labelled UTF-8 so that every reader decodes it; only the byte shuffle before gzip is missing, which h5wasm cannot add.
- *Unmeasured voxels:* NaN signal and errors, with `num_events` = 0. Measured zeros stay 0.

**Validation**, on two XtaLAB mini II / HyPix-3000 data sets (7,342 frames):
- *Decoder:* every frame matches its header statistics, and frames are identical, pixel by pixel, to an independent Python decoder.
- *Geometry:* forward predictions agree with a Python implementation to 10⁻⁸ px.
- *Gridding:* with the same geometry and mask, the accumulators agree with the reference Python implementation voxel by voxel over 3.3 million voxels: S and W to 10⁻¹⁴, E2 to float32 precision, identical N and coverage.
- *Refinement:* the in-browser refinement reproduces the Python one at every level. Final rms is 0.361 / 0.394 px and 0.191° (Python 0.359 / 0.392 px, 0.188°), with cell a = 4.0082, c = 5.0156 Å (Python 4.0083 / 5.0156), both with the distance at the header value.
- *Volume:* Bragg integrated intensities agree within 1 % (median 0.998).
- *Mantid:* `LoadMD` (Mantid 6.16.1) reads the file with its dimensions, frame, lattice and logs. SliceViewer draws HK planes at 60°.
- *Background:* simulated frames test the subtraction.
  - It recovers the background-free signal to 10⁻¹². That holds for a static background with 3 s sample frames against 10 s background frames. It also holds for a rotation-resolved background with one-frame bins, where the mount background varies strongly with ω.
  - 5° bins leave under a fifth of the residual a static average leaves.
  - A run without a matching background run is refused.
  - The isotropic estimate removes a simulated Kapton halo whose amount changes by 60 % with ω, leaving 2.2 % (rms) of it, with Bragg peaks within 2 %. The level of one ring is recovered within 1 % next to Bragg peaks, a diffuse streak over 8 % of the ring and a shadow over 5 %. Serial and parallel estimates are byte-identical.
  - The variance of B equals, to float32 precision, the exact sum over rates of (summed coefficient)² × variance. The check covers pixels that stay several frames in a voxel or split between voxels, ascending and descending scans with interpolated bins, and a static background. There it is about 3 times the variance of independent terms. σ² is (E2 + s² · EB2) / W² for any scale s.

  The Python implementation was run with the same geometry, mask and grid on 664 real frames. Its background accumulator agrees to 1.4 × 10⁻¹⁴ (static) and 1.6 × 10⁻¹³ (rotation, 5° bins) over 3.3 million voxels.
- *Parallel workers:* serial and parallel reductions give byte-identical accumulators and the same refined model. This was checked on simulated frames (tests, and in a browser with real Web Workers and nested workers) and on 736 and 3,608 real frames.
- *Speed:* 3,608 frames take about 40 s with 7 workers, against about 2 minutes serially, at about 1.5 GB.
- *Tests:* `tests/rigaku.test.js` checks each step on synthetic frames, including a simulated experiment whose refined geometry puts the Bragg peaks back on integer HKL. `tests/rigaku-local.test.js` checks every frame of a real experiment when `RIGAKU_DIR` is set.

## Geometry

The reciprocal metric is G\* = (UB)ᵀ·UB, with no 2π, taken from the file's UB matrix, or computed from `unit_cell_*` when there is no UB. The length of each axis per r.l.u. and the angle between two axes follow from G\* and the axes' HKL basis vectors (parsed from names such as `[H,H,0]`). Drawing is an affine map of the pixel grid, so bins keep their exact shape.

Real-space axes x, y, z in Å along a, b and c (a NEBULA3D 3D-ΔPDF, where the point (x, y, z) is at x·â + y·b̂ + z·ĉ) are drawn at the direct-cell angles: α between y and z, β between x and z, γ between x and y. The 3-D view places them along the unit cell vectors, and line-cut widths are in Å. A symmetry operation R given on h, k, l acts on fractional coordinates as W = Rᵀ, so on these axes as x′ = D Rᵀ D⁻¹ x with D = diag(\|a\|, \|b\|, \|c\|); without a cell, operations act on the axes directly.

## Validation

- **Reference implementation**: with no symmetry or with −1, the slice engine reproduces `average_slab()` from the original Python viewer. The test suite checks it against fixtures generated by that function. On a real 401³ volume, counts and empty pixels matched exactly, and values agreed to within float32 precision (at most 3×10⁻⁵ relative).
- **Every Laue class** is checked against a direct set-based implementation on random volumes with gaps.
- **Line cuts** are checked against a direct set-based implementation for every Laue class, on axis-aligned, diagonal and oblique (hexagonal) lines, in and out of a slice's plane, with σ and masks; a thin rod along an axis reproduces its row of voxels, and a wider one takes the same neighbours in and out of the plane.
- **Masks**: edge erosion is checked against a brute-force box search, and the outlier cut against an injected spike, and on pure Poisson volumes (0.3 counts per voxel under m−3m, 1 and 10 under mmm, as counts and as normalized data with variances), where a 5σ cut removes under 0.1% of the voxels while still catching a bright voxel among empty ones.
- **Surface nets** is checked to produce a closed, consistently oriented sphere.
- **UB refinement** recovers, on a synthetic crystal binned with a UB 0.2–0.4% and 0.4° off, the true cell within 5 × 10⁻⁵ Å in a and 10⁻⁴ Å in c, with and without noise, and on the example the cell it was generated with (see [Refining the UB](#refining-the-ub)).
- **I(Q)** is checked against a direct set-based implementation (orbits as sets of distinct images, in the grid or not) for every Laue class, with and without split voxels, a mask and variances, and for logarithmic and piecewise shells; the shell edges are checked against Mantid's Rebin rules; against the three-orbit shell above; and on a smooth isotropic intensity, which it recovers within 2% at every shell inside the grid, also with 46% of the voxels removed.

Timing for a 401³ volume in a browser: loading about 1.5 s; a 3-bin slice with 6/mmm about 40 ms; a 41-bin slice about 0.5 s; building the mask about 5 s. I(Q) with 6/mmm and 2³ sub-cells takes about 8 s with uniform shells and 7 s with 1% logarithmic ones (measured in Node, with 70% of the voxels measured); the example takes under 0.1 s.
