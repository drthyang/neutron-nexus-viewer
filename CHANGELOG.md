# Changelog

Notable changes to the NeXus Viewer, newest first. The version is package.json's.

## [Unreleased]

### Added

- **S(Q), F(Q) and G(r)** in the I(Q) view: the powder average normalised per atom with a composition (Faber–Ziman
  weights, ⟨b⟩², ⟨b_tot²⟩ with the incoherent part, the Laue term, ρ₀ from the cell; neutrons from the NIST table,
  X-rays with Waasmaier–Kirfel form factors), scaled ad hoc as PDFgetX3/N3 do (a single-crystal volume has no absolute
  scale; optionally with a smooth α(Q) for an I(Q) that rises or falls with its Bragg peaks) or taken as absolute, and
  transformed to G(r) = 4πr[ρ(r) − ρ₀] over a Q window set by the shell coverage, with
  an optional Lorch function, σ and a density check; a ρ₀ unusual for a solid asks to check Z against the file's cell. A **hot-voxel guard** warns (in the I(Q) view's caption,
  the options, the files and the agent tool) when a few voxels, typically at the coverage edge, carry the shell means
  and look like powder rings, and suggests the mask's edge erosion and outlier cut.
  Saved as `.sq`, `.fq` and `.gr`. The agent tool
  `pair_distribution` gives the same, with g, G_K, D and T (G(r) is returned as `g_r[].G`). Validated on a synthetic
  crystal volume against its exact S(Q) and G(r). Neutron b and σ are the NIST NCNR table of Sears (1992) as printed
  (b(Mn) = −3.73 fm, as MATERIA); the absolute X-ray scale and G_K, D, T use r_e² = 0.0794 barn per electron²; the ad hoc
  α weights each shell by Q²ΔQ, so the Bragg-free stretch below the first peak does not bias it; shells without data
  inside the Q window are named; each compared dataset uses its own cell for ρ₀; an isolated hot voxel warns from a 5%
  share of its shell.
- **Production tab: the colorbar can be hidden**, with a *Show colorbar* switch (on by default). The plot takes its
  room in the preview, SVG, PNG and PDF; the position and label are kept for when it is shown again.
- **Production tab: MOTIF's 26 fonts**, or any other by name; one that is not installed is marked. The PDF embeds the
  13 free ones themselves. For the others it uses a stand-in, which the panel names; for Helvetica, Arial, Times New
  Roman, Georgia and Menlo it has the same letter widths.
- **Production tab: *Same scale in every slice***, a switch (off by default) that draws all the slices at one scale, so
  a unit of K is as long in H–K as in K–L. Each slice filled its own page, and at one page width and 100 % their scales
  differed (by 1.5 in a hexagonal crystal). The length of a unit of each axis is now written in the panel.
- **Production tab: two text sizes and the ticks**: tick labels and titles each have a size, and the axis ticks point in
  or out, on any of the four edges. *Default style* brings the default ones back.

### Changed

- **Tall popovers scroll** within the room below their button instead of running off the window.
- **Production tab: what it opens with.** No journal and a default style: 9 pt tick labels, 10 pt titles, 0.5 pt lines,
  ticks in on the bottom, top and left. It was Nature's single column, 7 pt text and outward ticks on the bottom and
  left. The width is still 89 mm, and a journal still sets its own text size.
- **Production tab: plain black ticks.** Inward ticks have no light edge under them, so they are harder to see where the
  slice is dark.
- **Names of saved slices and figures**: the dataset, the plane, the fixed axis and its value, and the region along an
  axis not shown whole, like `demo_300K_HK_L0_H-10to10_K-10to10_figure.svg`. Regions of one slice had the same name
  before. There is no `=`, and an axis like [H,H,0] is `HH0`, in the names of line cuts too.

### Fixed

- **Open in NEBULA3D hung after the site moved to drthyang.com.** The viewer opened NEBULA3D at
  `drthyang.github.io/nebula3d/`, which now redirects to `drthyang.com/nebula3d/`; it then dropped the NEBULA3D tab's
  replies, which came from an origin it had not opened, so it never sent the volume, and NEBULA3D waited on *Waiting
  for the NeXus Viewer to send its volume…*. The viewer now opens NEBULA3D on its own site (one origin, no redirect),
  and takes a reply from the tab it opened on either of the site's two origins (`js/nebula3d-link.js`).

### Removed

- **Production tab: the page's own font.** A session that kept it opens in Helvetica.
