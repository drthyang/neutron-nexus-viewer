# User guide

[← README](../README.md) · [Features](FEATURES.md) · [Method](METHOD.md) · [Agent tools](AGENT.md) · [Development](DEVELOPMENT.md)

## Opening data

- **Local file**: click the dataset button or drop a `.nxs` or `.h5` file anywhere on the page. The file is read in the browser and never uploaded.
- **Example**: *Try the example* on the start page (or `?demo`) opens one synthetic hexagonal crystal at two temperatures, compared in split view with 6/mmm averaging and a 1-voxel edge mask. At 300 K (`examples/demo_300K.nxs`), short-range order gives diffuse rods along L at the M points; at 10 K (`examples/demo_10K.nxs`), they condense into superlattice peaks at even L. Both have coverage gaps, which symmetry averaging fills, and bright detector-edge voxels, which the mask removes: set the Laue class to *None* and *Clear* the mask to see the raw data.
- **Rigaku XRD frames**: *Reduce Rigaku XRD…* on the start page, or the reduction button in the top bar, turns a CrysAlisPro experiment folder into an HKL volume in the browser; see [Reducing Rigaku XRD frames](#reducing-rigaku-xrd-frames).
- **Links**: `?url=https://…/file.nxs` downloads and opens a file, and `&compare=https://…/other.nxs` adds a file to compare (repeat it, up to three times, for B, C and D). `&sym=6/mmm` applies a Laue class, and `&mask=1` (or `&mask=1,5`) applies a mask with that erosion radius (and outlier cut). The host must allow cross-origin requests.

The histogram is held in memory as float32. A 401³ volume needs about 260 MB and takes 1–2 s to read.

## Supported files

- **Mantid `MDHistoWorkspace`** (`SaveMD`): `/MDHistoWorkspace/data/signal`, `mask` and `D0`–`D2`, and `errors_squared` for the uncertainties of I(Q). The cell comes from the UB matrix in `experiment0/sample/oriented_lattice/orientation_matrix`, falling back to `unit_cell_*`. Axis names such as `[H,0,0]` or `[H,H,0]` give the basis vectors for the oblique geometry.
- **Any other `NXdata` group with a 3-D signal**, found through `@signal`, and `@axes` on the group or the signal. Axes may hold bin edges or bin centers. Size-1 dimensions are ignored, so a 4-D workspace with one integrated axis works. Without an HKL frame and a unit cell, the axes are drawn rectangular. Axes named `x`, `y` and `z` in Å are taken as real space along the cell axes a, b and c (a 3D-ΔPDF; see below).
- **[NEBULA3D](https://github.com/drthyang/nebula3d) files** written before it adopted the Mantid layout, which have no `NXdata`:
  - *Volumes* (`_ringremoved.h5`, `_braggpunched.h5`, `_backfilled.h5`, `_flattened.h5`): `/entry/data` in (H, K, L) order, `mask` (1 = valid), `sigma` (standard deviations, squared for I(Q) and line cuts), bin-center axes `h_axis`, `k_axis`, `l_axis`, and `ub_matrix`, which includes 2π.
  - *3D-ΔPDFs* (`_delta_pdf.h5`): `/data` with `x_axis`, `y_axis`, `z_axis` in Å along a, b and c, and the cell in the `lat_a` … `lat_gamma` attributes. Sections are drawn at the cell angles, and symmetry operations act on x, y, z as the real-space form of the given h, k, l operations. A ΔPDF changes sign, so it opens with the coolwarm colormap on a color range symmetric about 0; RdBu_r, also diverging, is in the colormap list. I(Q) and the NEBULA3D export need reciprocal-space axes and are not available for it.

  As with Mantid's D0, D1, D2, the axes are listed fastest-varying first: L, K, H for volumes, z, y, x for ΔPDFs.
- **Compression**: deflate (gzip), shuffle and the other filters built into HDF5. Plugin filters (LZ4, Blosc, bitshuffle) are not supported.
- **Limits**: 3-D histograms up to about 3.5 GB as float32. The signal is shown as stored, with no `num_events` normalization. Non-uniform bins are drawn as if uniform.

## Reducing Rigaku XRD frames

*Reduce Rigaku XRD…* (on the start page, or the button next to ⓘ in the top bar) makes an HKL volume from the raw frames of a Rigaku Oxford Diffraction single-crystal experiment, as CrysAlisPro writes them.

1. **Choose folder…** and pick the experiment folder: the one holding `frames/` with the `*.rod_img` files, the `.par` files and `expinfo/`. The browser asks to "upload" the folder; nothing leaves your computer. The dialog lists:
   - the runs, each with its scan, κ, φ and exposure;
   - the detector, wavelength, monochromator, temperature and Laue class;
   - the cells of the orientation matrices CrysAlisPro stored;
   - whether the first frame decodes to the statistics in its header.
2. **Choose the options:**
   - **Runs**: untick runs to leave them out.
   - **Measured background** (optional): *Choose background folder…* and pick frames taken at the experiment's distance, 2θ arm, beamstop, collimator and exposure, in the same session. The folder is checked against the experiment, and frames from a different setup are refused with the reason. Then choose its kind:
     - *Rotation scan (empty mount)*: the mount without the crystal, scanned with the same runs (same κ, φ and ω range). Each run subtracts the background run measured at its κ and φ, binned in ω (*ω bin*, 5° by default) and interpolated to each frame. The dialog lists any run without a matching background run.
     - *Static (air only)*: frames with the crystal and mount out of the beam, averaged into one background for all frames. It can't follow a background that changes with rotation.

     The background is subtracted pixel by pixel as counts (rate × each frame's exposure), before the solid-angle and polarization correction. *Scale* multiplies it first; keep it at 1 unless the region next to the beam goes negative. The background's own counting error is added to σ. It does not remove fluorescence or Compton scattering from the sample.
     - *Remove* drops the background folder.
   - **Isotropic background** (optional): without a measured background, *Estimate from the frames* removes a Kapton mount and air. Their scattering depends only on 2θ; in every *ω bin* (5° by default) each ring of 2θ gets the level of its pixels, leaving out Bragg peaks, diffuse features and shadows, and the level is interpolated to each frame. It removes everything isotropic, so also Compton scattering, fluorescence and the isotropic part of the sample's own scattering (I(Q) is lower). *Scale* multiplies it. The result's report gives the level over ω, and the report file the level against 2θ. It can't be combined with a measured background.
   - **Output cell**: the indexing of the volume, as a transformation of the refined cell. Each row of the matrix is an output basis vector in units of a, b, c: a′ = 1 0 0 is a, and b′ = 1 2 0 is a + 2b. Entries may be fractions such as 1/2. The note below shows the resulting cell. Presets:
     - *CrysAlis cell*: the identity.
     - *2 × 2 × 2 cell*: doubles every index, as in neutron reductions that use a doubled cell.
     - *Orthohexagonal*: for hexagonal cells.
     - *Match dataset A*: when a volume is open, takes the multiple from A's cell and puts the voxel centres on A's, so the two compare voxel by voxel.

     A transformation that would invert the handedness is refused.
   - **Voxel**: the bin width in output r.l.u. The default, 0.05 in the CrysAlis cell, is about the width of the Bragg peaks and of a 0.5° frame at high Q.
   - **Steps per frame**: each frame's rotation is split into this many steps sharing its counts.
   - **Normalization**: *Solid angle + polarization* (the default) divides by each pixel's solid angle and the polarization factor. *Exposure only* gives counts per second per pixel.
   - **Refine the geometry**: fits the beam centre, detector rotation, goniometer offsets and orientation (per run) to the Bragg peaks in the frames, starting from the best CrysAlisPro matrix. The detector distance stays at its calibrated header value, which sets the absolute cell scale. Turn refinement off only to see the stored model as it is.
   - **Open the result**: as a new dataset, or to compare with the open one.
3. **Reduce.** The frames are read three times: for the detector mask, for the Bragg peaks, and for the mapping. The work is spread over the computer's cores, with the same result as a single-core run. Expect about 40 s for 3,608 frames on an 8-core laptop, and about 1.5 GB of memory. *Cancel* stops it.

The report lists:
- the frame checks and the mask;
- the peaks found and indexed, and with which matrix;
- the refined geometry's residuals and any runs that needed a drift model;
- the cell, the grid and the measured voxels.

*Download .nxs* saves a Mantid `MDHistoWorkspace` that `LoadMD` reads. Voxels without data are NaN, and `num_events` counts the detector pixel-frames in each voxel. *Report (.json)* saves the full report with the refined model.

Not applied: absorption (it needs the crystal's shape) and symmetry averaging (use **Symmetry averaging** in the panel). Without a background, air scatter shows near Q = 0; a measured one leaves the sample's fluorescence and Compton scattering, which an estimated isotropic one also removes. Where runs with different absorption meet, the volume can show steps. The method is in [Method → Rigaku reduction](METHOD.md#rigaku-reduction).

## The screen

- **Top bar**: the datasets, then the status and ⓘ for the full dataset details, a summary of the method and links to these guides. The status also shows work in progress (building a mask, I(Q), the NEBULA3D export, opening B, C or D): the job that started first and how far it is, with the number of others ("Mask · 45% +1"), and a thin bar along the bottom edge of the top bar for all of them together; hover it for the list. Each dataset is a chip with its file name over one line of facts: the cell (angles other than 90°), the grid and the measured fraction; hover for the details, such as the reciprocal lattice, bin widths and mask. Click A to open another file, or *Compare…* to add another one (B, C, D); see [Comparing](#comparing-datasets). Long file names are shortened in the middle. If a file cannot be opened, the chip returns to *Open .nxs file…* and the message says which files open, with a link to [Supported files](#supported-files).
- **Control panel** (left, collapsible; each section folds to a one-line summary), in the order you work:
  - **Processing**: the pipeline *Measured voxels → Mask → Symmetry average → Views → NEBULA3D*, one line per stage with its state, followed by the Symmetry, Mask and UB controls. Active stages are highlighted, and clicking a stage jumps to its controls. Hover a card's title for what it does, and click a card's header to fold it to its title and state ("6/mmm · 24", "12.2% removed") or open it again; clicking its pipeline stage also opens it. Processing applied by a link or the example opens with its cards folded, so the Export section shows without scrolling. Longer help in the dialogs and popovers is folded until you open it.
  - **Export**: the last step: I(Q), the volume reduced to 1-D, and handing the processed volume to NEBULA3D.
- **Workspace**: a header row with the click mode and its **?** (the [gesture card](#the-gesture-card)), the display controls (see [Display](#display)) and the layout, then four views: HK, HL, KL, and the 3-D view, I(Q) or the line cut, which share the fourth place (the *3D | I(Q) | Cut* switch in its header picks one). On narrower windows the header row drops its button labels and colorbar (hover a button for its name), and wraps onto a second row when it still does not fit.
- **Panel footer**: copyright, the license and a link to this documentation. The ⓘ popover links to each guide.

The layout follows the screen:

- **Narrow screens** (below 1000 px, such as phones and tablets held upright): the views come first, one under the other (two per row from 700 px), each at most as tall as the screen, and the panel follows them; the page scrolls. The layout buttons are hidden, since every view is shown. When comparing, the top bar leaves out the app name, the status text and the *Compare…* label (the button keeps its icon), so the file names fit. On a phone (below 640 px) each dataset keeps a compact chip: its letter and the part of its file name that differs from the others ("300K", "10K"); with three or four, the chips scroll sideways.
- **Short windows**: the panel stays beside the views, which keep a usable height; the views scroll.
- **Touch screens**: buttons, fields and sliders are 36–44 px tall (the **?** is 36 px), two fingers pinch and pan a slice or a plot, and a double-tap returns it to the full view (see [Zoom and pan](#zoom-and-pan)). On a touch-only device the gesture card lists the touch gestures.
- **Large screens at 100% scaling** (more than 2560×1440, such as 4K and 5K monitors): the whole interface, plot text included, is drawn 1.25–2× larger, so it is not tiny. Browser zoom (⌘ + / Ctrl +) adjusts it further.

## Symmetry averaging

Pick a Laue class, or type generators and press *Apply*. Operations are written like coordinate triplets and act on reflections: `h+k,-h,l` is the six-fold rotation about c* in hexagonal axes, and `-h,-k,-l` is inversion. Real-space triplets such as `x-y,x,z` are also accepted. Separate operations with `;`. *Group operations* lists the closed group.

The status line reports how much the operations change the cell metric. A warning above 2% usually means the operations belong to a different setting. Operations that do not map bin centers onto bin centers are rejected with an explanation. See [Method → Symmetry](METHOD.md#symmetry-averaging).

## Mask

The mask removes voxels from the measured data before symmetry averaging:

- **Edge erosion**: removes measured voxels within *r* voxels of unmeasured ones. Detector edges leave spurious values there.
- **Outlier cut k·σ**: removes voxels more than *k* standard deviations above the median of their symmetry equivalents: the robust spread of the equivalents, but at least their counting error from the file's uncertainties, so counting noise in low-count data is not cut. It needs a Laue class; 0 disables it.

*Apply mask* builds it (a few seconds for a 401³ volume), and *Clear* removes it. *Show removed voxels* averages only what the mask took out, so you can check that it hits artifacts. *Download* saves the mask as a gzipped NumPy `.npy` in the signal's storage order (1 = edge, 2 = outlier): `signal[mask > 0] = np.nan` applies it in Python. See [Method → Mask](METHOD.md#masking-detector-edge-artifacts).

## Refining the UB

*Refine UB…* (in the Processing panel, on the **UB · refine, reindex** card under the mask) fits the orientation and the cell of dataset A's UB to the Bragg peaks of the volume, with the cell constrained to a crystal system, and hands the refined UB to [reindexing](#reindexing-with-a-new-ub). A needs HKL axes with uniform bins and a UB matrix, as for reindexing. Refine a volume that is not symmetrized: averaging with a UB that is off splits each peak into the images of its equivalents.

- **Crystal system**: cubic (a), hexagonal or trigonal on hexagonal axes (a, c), trigonal on rhombohedral axes (a, α), tetragonal (a, c), orthorhombic (a, b, c), monoclinic with b or c unique (a, b, c and β or γ), or triclinic (all six). The dialog starts with the system of the Laue class chosen under **Symmetry averaging** when A's cell fits it, and otherwise with the most symmetric system whose metric A's cell has within 1% and 1°. A system the cell is more than 5% or 5° away from is refused: the cell is in another setting, so reindex it to the standard setting first.
- **Index tolerance**: peaks within this many r.l.u. of integer indices, in every index, are fitted (0.15 by default).
- **Peak search** (folded): how many of the strongest peaks to use (500), the threshold (local maxima more than 10 robust standard deviations above the median voxel), and the box around each peak, in voxels (empty: sized to the peaks' width).

*Find peaks and refine* finds the peaks in A's worker, then fits. Changing the system or the tolerance refits at once from the same peaks. The result lists:
- the peaks found, those within the tolerance, and those used: a peak far off the fit (a twin, a powder ring) is left out;
- the refined cell with its standard uncertainties, written as 4.19979(3), and its volume;
- the rms residual, in Å⁻¹ and in voxels, and per index;
- the unconstrained (triclinic) fit, to compare;
- how far the orientation turned, and how far reindexing would move the indices at the grid's corners;
- a warning when the peaks used did not settle, fewer than half were used, the residuals average more than half a voxel, or the constraint raises the rms by more than 50%.

*Reindex with this UB…* opens the [reindexing](#reindexing-with-a-new-ub) dialog with the refined UB. *Save UB (.mat)* writes an ISAW UB file with the cell and its uncertainties, which Mantid's `LoadIsawUB` reads. *Peaks (.csv)* saves every peak found: its integer indices, its indices in A and under the refined UB, d, the residual, its intensity and whether it was used.

The uncertainties are statistical: they do not include the calibration of the reduction (detector distance, flight paths, wavelength), which scales every cell refined from the volume. See [Method → Refining the UB](METHOD.md#refining-the-ub).

## Reindexing with a new UB

*Load ISAW UB…* (on the **UB · refine, reindex** card) resamples dataset A onto the HKL grid of another UB matrix, such as one refined in Mantid, one [refined here](#refining-the-ub) or one in another cell setting, and opens the result as a new dataset or to compare. The file is an ISAW UB file (`.mat`), as Mantid's `SaveIsawUB` writes it. A needs HKL axes with uniform bins and a UB matrix, as Mantid `MDHistoWorkspace` files and NEBULA3D volumes have.

The dialog shows both cells and the transformation between the indexings, H′ = T·H. When T is close to an integer matrix, it names the setting (the identity for a refined UB of the same cell) and the angle by which the orientation turned. Otherwise it warns that the new UB describes a differently oriented lattice, which usually means a UB from another sample frame. The new grid covers the measured voxels. Each voxel size defaults to one old voxel along that direction, rounded to 1/n so that integer indices fall on voxel centres; *Sub-samples* sets how many samples per axis each new voxel averages. A 101³ volume takes under a second; grids above 65 M voxels are refused, so use larger voxels there.

The result has [H,0,0], [0,K,0] and [0,0,L] axes of the new cell, the new UB with the cell's standard uncertainties when the UB came with them (Mantid's `unit_cell_*_error`), uncertainties when A has them, and the transformation, the previous UB and both file names (and, for a refined UB, the refinement) in its logs. *Download .nxs* saves it as a Mantid file that `LoadMD` reads. The volume is resampled as measured, so mask and symmetrize the result. A dataset opened to compare is drawn on A's axes: equal coordinates are equal indices, which are not the same Q in the two indexings. See [Method → Reindexing](METHOD.md#reindexing-with-a-new-ub).

## Display

The color scale is set in the workspace header, above the views: the colormap, vmin and vmax on either side of the colorbar, and the scale.

- **Scale**: asinh (with a softening value), lin or log. *Auto* sets vmin to 0, vmax to the 97th percentile, and softening to the median of the positive values in the current slices.
- **Saturation knob** (the slider under the colorbar): sets vmax on a log scale, from about 1/30 to 30 times the *Auto* vmax in the middle. Left saturates more. For signed data (a ΔPDF), vmin follows as −vmax, except on log; otherwise vmin stays. vmax and the knob follow each other. The arrow keys step the knob by 10^0.02, and Home and End go to the ends. *Auto* puts it back in the middle. With own color ranges, it sets the range that vmin and vmax show.
- **Own color ranges** (when comparing): the chain button left of vmin gives each dataset its own vmin, vmax and softening, for data on different scales such as X-ray and neutron counts. See [Comparing datasets](#comparing-datasets).

The sliders button next to *Auto* opens the other options:

- **Softening** (asinh only): values below it are shown nearly linearly.
- **View ±**: shows ± this many r.l.u. around the origin. Leave it empty for the full range.
- **Guides**: dashed lines where the other two slices cut each view.
- **HKL grid**: thin lines at integer values of each view's axes, such as integer H and K in the HK view. (On axes that are not in r.l.u. the switch is named *Integer grid*, and the lines are at whole-number values of those axes.) They follow the true axis directions, so on a hexagonal cell they meet at 60°. An axis whose lines would be closer than 6 pixels gets none.
- **Nominal cell angles**: snaps direct-cell angles within 1° of 60°, 90° or 120° for drawing. Otherwise the angles derived from UB are used.

Axes are drawn with the reciprocal metric of the cell. Axes that share a unit have the same length per r.l.u. and share one tick step. Views whose axes are not orthogonal show the angle between them, for example ∠ 60° for HK in a hexagonal cell.

## Slice views

- **Footer**: slab center and full thickness of the integrated axis, as slider or number. Bins whose centers lie within thickness/2 of the center are averaged. Views update live while you drag.
- **Header**: plane, position, then the slab's bins, the fraction of the plane measured and the symmetry (on a second line when they do not fit; hover for the full sentence), with buttons for *Reset zoom*, *Figure*, *Save PNG*, *focus* and *maximize*.
- **Hover**: shows the coordinates, the value and the number of pooled voxels.

### Zoom and pan

Every slice zooms and pans the same way in any click mode, as the slice views in [NEBULA3D](https://drthyang.github.io/nebula3d/) do, and as an embedded map does. The **?** beside the click modes lists the gestures (see [The gesture card](#the-gesture-card)).

- **Wheel**: when the page cannot scroll (the views fill the window), the wheel zooms about the pointer. When it can (a short window, or the stacked views on a narrow screen), a plain wheel or two-finger scroll over a view scrolls the page, and the view says *Use [Ctrl] + scroll to zoom* (*[⌘]* on Apple platforms, drawn as a key cap) for a moment; **Ctrl/⌘ + wheel** zooms about the pointer. A trackpad **pinch** zooms too (Chrome, Edge and Firefox send it as Ctrl + wheel; Safari's pinch gestures are read too). One wheel notch is a factor 2 in any browser; a trackpad zooms smoothly. A sideways scroll is left to the page.
- **Drag**: a **Shift-drag** or a **middle-button drag** pans; on a touch screen, two fingers pinch and pan, on a slice or a plot alike. The window's centre stays on the data, so a slice cannot be dragged off screen.
- **Double-click** (or *Reset zoom* in the view's header) returns to the full view, as does a **double-tap** on a touch screen: two taps within 320 ms and 30 px. The first tap does not move the other slices.
- **Keys**: on a focused slice (click it, or Tab to it), **+ / −** zoom about the centre, the **arrow keys** pan a tenth of the view, and **0** returns to the full view.

Zooming keeps the window's shape and stops at two bins across; zooming out to the full view's size returns to the full view.

### The gesture card

A click or tap on the **?** beside the click modes (or Enter / Space on it) opens a card with one row per action: Zoom, Move, Reset, Box zoom and Cut, each way drawn as key caps and pointer glyphs. ⌘ or Ctrl + scroll, a pinch or + / − to zoom; Shift + drag, a middle-drag or the arrow keys to move (keys act on the focused view: click it or Tab to it); a double-click, 0 or *Reset zoom* to reset; *Box zoom* then a drag, Esc to cancel; *Cut* then a drag across a slice, with Shift pressed mid-drag for a lattice direction. ⌘ shows on Apple platforms (iPad included), Ctrl elsewhere. A touch-only device (a coarse pointer with no hover) shows the touch gestures instead, on the slices and plots: a pinch, a two-finger drag, a double-tap.

Esc, the × or a second press on the **?** closes it, and focus returns to the **?**; a click outside it, or focus leaving it, closes it too. It does not open on hover, where it would cover the display bar. Until the card has been opened once, the **?** carries a small dot (remembered by the browser); nothing opens by itself.

### Clicking a slice

The workspace header switches what a click or a drag does:

| Mode | Click | Drag |
| --- | --- | --- |
| **Navigate** (default) | moves the other two slices through the point | the same, continuously |
| **Box zoom** | — | zooms into the box, then returns to *Navigate*; with a common unit, the window is widened so both axes span the same length |
| **Cut** | — | draws a [line cut](#line-cuts); a drag from an end of the cut moves that end |

*Box zoom* is a one-shot tool: its button arms it, one box dragged on a slice or a plot zooms into it, and the views are back in *Navigate*. A second press of its button, or Esc wherever focus is (inside a dialog, Esc closes the dialog first), puts it away; a click, or a box under two bins across, leaves it armed. Shift and the middle button pan in every mode, also in *Cut*: Shift held before a drag pans, and pressed during a drag it keeps the cut along a lattice direction.

## Line cuts

A line cut is a 1-D profile through the volume along any line in 3-D: drawn in one of the slices (*3-D volume → 2-D slice → 1-D cut*), or typed, like one along (H, H, H). Each point averages a rod of voxels around the line, W across in every direction, not the slice's slab. A cut drawn in a slice lies in its plane, so it follows the slice as you move it; the slice's thickness does not change the cut.

- **Drawing**: choose **Cut** in the workspace header (or *Draw a cut* in the empty cut view) and drag across a slice. The ends snap to voxel centres; press Shift during the drag to keep the cut along a lattice direction, such as (H, 0), (H, H) or (H, 2H) (Shift held before the drag pans the slice instead). Drag an end to change the cut, or drag elsewhere to draw a new one. The first cut shows in the fourth place; after that the fourth place stays as you set it, so you can change a cut while watching the 3-D view. The cut shows on a slice it lies in as a line between two handles inside a dashed band, where its rod meets the slice's plane; on the other slices, where its rod passes through them: a dashed ellipse, its section, around a dot on its line; and in the 3-D view as a line through the slices inside the translucent rod of voxels it averages.
- **Typed ends** (footer): *From* and *To* take three coordinates. When they share one, like `-3, 0, 1` and `3, 0, 1`, the cut lies in the slice through it, which moves there: for these, the HK slice moves to L = 1 (the cut's current slice is kept when the ends fit it). When they share none, like `-2, -2, -2` and `2, 2, 2`, the cut is free in 3-D: here along (H, H, H), and the slices stay where they are.
- **Width W**: the diameter of the rod around the line, the same in every direction across it: in the slice's plane and out of it. It is in Å⁻¹ with a lattice (with 2π, as for I(Q)) or in the axes' unit otherwise. The slider covers half a voxel to 30 voxels on a log scale; empty means three voxels.
- **Points**: along the axis the cut changes most along (H for a cut along (H, 0.5H+1, 0) or (H, H, H)), every bin width of that axis by default; *Step* in the options changes it. Each point averages the voxels whose centres lie within W/2 of the line, in 3-D, and within half a step of the point, pooled with their symmetry equivalents as in the slices. See [Method → Line cuts](METHOD.md#line-cuts).
- **Plot**: as for I(Q): *Lin | Log*, hover to read the point's coordinates and I ± σ with the voxels pooled for each dataset (the point is marked on the slice), drag a box to zoom (a flat drag zooms along the cut only), Ctrl/⌘ + wheel or a pinch to zoom about the pointer, Shift-drag (or two fingers on a touch screen) to pan, and double-click (or double-tap) for the full range. The options also hide the error band. σ comes from the file's uncertainties, read the first time a cut or I(Q) needs them.
- **Comparing**: both datasets are cut along the same line with their own grid, symmetry and mask, and drawn as two curves; *A / Split / B* chooses which are shown.
- **Download** (the arrow in the header) saves the points in a file named after the path, like `<file>_cut_H_0_1.csv` (`<A>_vs_<B>_cut_…` when comparing), as
  - **CSV**: a header row (`H,K,L,I,sigma,voxels`, or `I_A`, `sigma_A`, … for each dataset when comparing), then one row per point with its three coordinates and I, σ and voxels, and empty cells where there is no value; for spreadsheets and `pandas.read_csv`.
  - **Text (.dat)**: a commented header with the ends, slice, rod diameter, step, symmetry and mask, then one row per point with its position along the axis, its three coordinates, and I, σ and voxels for each dataset, `nan` where there is no value; for `numpy.loadtxt`.

  *Save PNG* exports the plot with a title and a legend.

## 3-D view

A transparent isosurface of the binned, symmetrized and masked volume, with the current slices as planes, clipped to the view range. The footer sets the isosurface level (log slider or typed; empty returns to the automatic level) and the surface and slice opacity. The options button sets the grid (about 64, 100 or 150 blocks per axis) and hides the slices. The [line cut](#line-cuts), when there is one, shows as a line through the slices inside a translucent tube, the rod of voxels it averages. The line is solid where it is in view and faint where a slice hides it, with a white collar where it crosses another slice. The box's H, K and L axes are drawn in their colors, each with its letter. Drag to rotate, scroll to zoom, right-drag to pan, and use ↺ to reset the camera, which frames the box to fill the view, as when a file opens.

## I(Q)

I(Q) reduces the masked, symmetrized volume to one dimension: the mean intensity in each shell of |Q|, over the part of the shell that has data. Open it with *I(Q)* in the header of the 3-D view (the two share the fourth place), *Show I(Q)* in the **Export** section, or *Compute I(Q)* in its empty view. It is computed only once asked for, not when a file opens; after that, it is recomputed while shown when the symmetry, the mask or its settings change.

- **Normalization**: unmeasured and masked voxels are left out, not counted as zero, so gaps in coverage do not lower I(Q). Symmetry-equivalent voxels are pooled as in the slices, and each orbit counts with its multiplicity, so a shell is not biased toward the directions that were measured best. See [Method → I(Q)](METHOD.md#powder-average-iq).
- **Q bins** (footer): the ΔQ field takes Mantid `Rebin` parameters. `0.05` gives shells of 0.05 Å⁻¹; a negative step gives logarithmic shells, so `-0.01` means ΔQ/Q = 1% (suited to the constant Δd/d resolution of time-of-flight instruments); `0.5, 0.02, 3, 0.05, 10` gives 0.02 Å⁻¹ shells from 0.5 to 3 Å⁻¹ and 0.05 Å⁻¹ shells from 3 to 10 Å⁻¹, and any mix of ranges works. As in Mantid, a range ends at its boundary with a last bin of 0.25 to 1.25 steps. Empty means shells of the shortest bin step in |Q|.
- **ΔQ slider**: changes a single step on a log scale, from a tenth of the shortest bin step to 20 times it (or ΔQ/Q from 0.1% to 20% for logarithmic shells), and recomputes I(Q) as it moves. Typed values apply on Enter.
- **Q range**: Q min (empty for 0; the shortest bin step for logarithmic shells) and Q max (empty for all the data) bound a single step; ranges typed in the ΔQ field set their own, and the fields are then disabled. *Lin | Log* in the view's header switches the intensity scale. |Q| is in Å⁻¹ with 2π, from the file's UB matrix or cell; axes already in Å⁻¹ (Mantid's Q frames) need no cell.
- **Options** (the sliders button): *Split voxels* shares each voxel between the shells it overlaps by dividing it into 2³ or 3³ sub-cells, each binned by its own |Q|; *Centres* bins whole voxels, which is faster but aliases when ΔQ is close to the voxel size. The error band (±σ) and the shell coverage (the dashed grey line, right axis, named in the legend) can be hidden.
- **Uncertainties**: σ is propagated from the file's `errors_squared` (or `errors`), read the first time I(Q) is computed. Without them, the curve has no error band and the text file has `nan` in its σ column.
- **Coverage**: the fraction of each shell's volume that has data, after symmetry. Where it falls (beyond the measured region, or where shells leave the grid), I(Q) rests on few voxels. It is drawn in grey, apart from the datasets' colors; when comparing, each dataset's coverage has its own dashes, named in the legend ("A coverage", "B coverage").
- **Plot**: hover to read Q, d = 2π/Q, and I ± σ with the coverage of each dataset. Drag a box to zoom (a flat drag zooms Q only), in any click mode; with *Box zoom* armed, the box also returns the views to *Navigate*. The wheel, a pinch (a trackpad's, or two fingers on a touch screen), Shift- or middle-drag, a two-finger drag and the keys zoom and pan as on a slice (see [Zoom and pan](#zoom-and-pan)): along Q, about the pointer or the fingers' midpoint, and the intensity too once a box has set its range (zoomed back out to its full size, it fits the curves again). The window starts at Q ≥ 0. Double-click, double-tap or *Reset zoom* returns to the full range.
- **Comparing**: both datasets are reduced on the same shells, each with its own grid, cell and mask, and drawn as two curves; *A / Split / B* chooses which are shown.
- **Download** (in the view's header or the Export section) saves a text file, `<file>_IQ.dat` (when comparing, the two names joined with their shared words once: `demo_300K` and `demo_10K` give `demo_300K_vs_10K_IQ.dat`): a commented header with the file, cell, shells (also as Rebin parameters, to reproduce them in Mantid), symmetry, mask and normalization, then one row per shell with Q (the shell centre, the midpoint of its edges), I, σ, coverage and the number of voxels with data, for A and B when comparing. `numpy.loadtxt` reads it directly. *Save PNG* exports the plot at 3× with a title and a legend.

### S(Q), F(Q) and G(r)

*I(Q) | S(Q) | F(Q) | G(r)* in the header of the I(Q) view turns the powder average into the total-scattering functions of the PDF community: the structure factor S(Q), F(Q) = Q[S(Q) − 1], and the pair distribution function G(r) = 4πr[ρ(r) − ρ₀], the sine transform of F(Q). They use the conventions of PDFgetX3/N3 and PDFgui, as reviewed by Keen (2001) and Peterson et al. (2021). See [Method → S(Q), F(Q) and G(r)](METHOD.md#sq-fq-and-gr).

- **Composition** (the I(Q) options, the sliders button): a formula per formula unit, with fractional counts for partial occupancies (`Fe3.26Ge2`), and Z, the formula units per cell — the file's cell, which may be a supercell of the structure's: a 2a × 2a × 2c cell holds eight. From these and the file's cell the options list the atomic fractions, ⟨b⟩², ⟨b²⟩, ⟨b_tot²⟩ (with the incoherent part), the Laue term, the Faber–Ziman weights of the partial structure factors and the number density ρ₀ (type ρ₀ for files without a cell); a ρ₀ outside 0.02–0.2 Å⁻³ gets a note to check Z. *Neutrons* uses the scattering lengths of the NIST table (Sears 1992), and *X-rays* the form factors f(Q) of Waasmaier & Kirfel (1995).
- **Scale**: a volume from a single crystal has no absolute scale, and its background has often been subtracted. *Ad hoc* (the default) does what PDFgetX3 does: it scales I(Q) to the self term and removes a polynomial from F(Q). Slowly varying errors (backgrounds, Compton or incoherent levels, inelasticity) end up below r<sub>poly</sub> in G(r) (0.9 Å by default). The scale is then approximate: refine a scale factor when you fit a model. *Absolute* takes the volume as barn sr⁻¹ per atom (for X-rays, r<sub>e</sub>²f² per atom with Compton scattering removed). *α(Q) degree* (0 by default) lets the scale vary smoothly with Q, as exp P<sub>k</sub>(Q). Use it when I(Q) rises or falls together with its Bragg peaks, so that one α cannot fit both ends. Keep it small (1–3). *Self term* chooses ⟨b_tot²⟩ (incoherent included, the default) or the coherent ⟨b²⟩ (PDFgetN3); with *Ad hoc* it changes only the amplitude, by their ratio.
- **Q range**: by default, from the first shell above the origin to where the shell coverage first drops below a half, so G(r) is not built on shells with few voxels; type Q min and Q max to choose. Every dataset is reduced on A's range, with ρ₀ from its own file's cell. Shells inside the range that have no data count as F(Q) = 0 in G(r), as the Q beyond the range does; *⚠ Missing shells* in the options names them. The **r range** sets G(r)'s grid (0.01–30 Å in 0.01 Å steps), and *Lorch modification* multiplies F(Q) by sin(πQ/Q<sub>max</sub>)/(πQ/Q<sub>max</sub>), which removes termination ripples and broadens the peaks.
- **Density check**: below the first peak G(r) = −4πρ₀r. The options give the slope there divided by −4πρ₀: near 1 when the scale is right, whatever the ad hoc α says.
- **Hot voxels**: *⚠ hot voxels* in the view's caption (hover it; with several datasets it names the ones that warn), and a warning in the options, mean a few voxels carry the shell means. In half the shells, one voxel gives more than 4% of the intensity; clean volumes stay under 2%. These are most often voxels at the edge of the measured region, where the reduction's normalisation blew up, and they look like sharp powder rings. One voxel 20 times or more above its neighbours that gives over 5% of a shell also warns. Apply the **Mask** (edge erosion 1–2 and the outlier cut) before computing S(Q).
- **What a single crystal cannot give**: extinction of strong Bragg peaks, gaps in coverage that drop whole reflections, multiple scattering, absorption and magnetic scattering are not corrected. With the Bragg peaks masked, the transform is that of the diffuse scattering alone, not G(r).
- **Download** saves `<file>.sq`, `.fq` or `.gr`, with a header of every value used (composition, coefficients, ρ₀, the Q window, α and the polynomial, the modification function), then Q or r, the value and σ.

## Comparing datasets

Up to four datasets can be compared, such as one crystal at four temperatures. *Compare…* in the top bar, or dropping a file on it, opens another dataset next to the first (A), as B, then C and D.

- **Two datasets** split every slice along its diagonal, from the top-left to the bottom-right corner of the view: A fills the lower-left half and B the upper-right half.
- **Three or four** share every slice in quadrants about the center of the view: A lower left, B lower right, C upper left and D upper right. With three, the fourth quadrant stays empty. With a symmetric pattern centered in the view, as for a Laue class with mirror planes, the quadrants show equivalent regions.

White gaps mark the cuts, the other datasets' parts are hatched where they have no data, and tags in the corners name the datasets: each has its letter and the part of its file name that differs from the others (`demo_300K.nxs` and `demo_10K.nxs` give "300K" and "10K"), or the start of the file name ("demo_300K…") when the names have no such part. Hover a tag, or click or tap it, for the full file name; a click on a tag does not move the slices. The quadrants follow the visible window, so zooming or panning moves the center they meet at.

Each dataset gets its own chip in the top bar, after A and the split icon, with its facts. While it loads, and while its mask is built, its chip shows the step, and the status in the top bar the progress; an amber *!* marks warnings (hover to read them).

- **Shared**: slice positions and thickness, zoom and pan, symmetry, mask settings and the color scale apply to every dataset, so their parts are directly comparable. *Auto* pools them all.
- **Own color ranges** (optional): when the datasets' intensities differ by orders of magnitude, as X-ray counts next to neutron data, one range leaves some of them black or saturated. The chain button left of vmin gives each dataset its own vmin, vmax and softening, and each starts from its own *Auto* range. The letters beside it pick the dataset whose range vmin and vmax show and set (they follow the dataset shown alone), and *Auto* then ranges each dataset on its own slices. The colormap and the scale (asinh, lin, log) stay shared. Colors are then comparable within a dataset but not between them. *Save PNG* draws one colorbar per dataset shown, under its letter. Click the button again to share one range: the one in the controls, or the pooled *Auto* range if no range was edited.
- **A / Split / B / C / D** in the workspace header shows one dataset over the whole view, or the split.
- **Hover** reads every dataset at the cursor, the one under it first. View headers show the slab's bins and the fraction of the plane measured for each ("A slab 3 bins · 75.5% measured · 6/mmm | B 75.5% measured"), on a second line when they do not fit beside the title. The views of a row wrap together, so their plots keep the same height.
- **I(Q) and line cuts** draw one curve per dataset (A blue, B amber, C green, D violet), and the saved files have columns for each.
- **Processing**: each dataset has its own worker and mask, built with the same parameters on its own data. Symmetry operations are mapped onto each grid; if they do not fit one, that dataset is used as measured and its chip says so.
- **Axes**: all datasets are drawn on A's axes and lattice geometry. Files should share the same axes (for example all `[H,0,0]`, `[0,K,0]`, `[0,0,L]`); the grids may differ. A dataset with A's axes in another order, such as a NEBULA3D volume (L, K, H) next to the Mantid file it came from (K, L, H), is read in A's order. A chip warns when its axis names differ from A's.
- **3-D view**: the isosurface is A's; the slice planes show the same split as the views.
- **Replace**: click a chip to swap in another file. **Remove** (× on the chip, which also cancels a loading dataset) frees its letter for the next *Compare…*; the others keep theirs. Opening a new file as A removes them all.

## Export for NEBULA3D

The **Export** section at the bottom of the panel hands the processed volume to the 3D-ΔPDF pipeline of [NEBULA3D](https://github.com/drthyang/nebula3d). NEBULA3D does not symmetrize, so choose a Laue class (and a mask) first.

- **Open in NEBULA3D** opens NEBULA3D in a new tab and builds the volume while it starts, and NEBULA3D shows the build's progress meanwhile; it then loads the volume and selects it as its dataset, ready to configure and run. The card reports when NEBULA3D has loaded it. If the browser blocks the tab, allow pop-ups for this site.
- **Download** saves the same file, to open in NEBULA3D with *Load volume…* (or to put in the data folder of its desktop app).

- **Content**: every voxel is the mean of the measured, unmasked voxels among its symmetry equivalents, as in the slices; voxels with none are written as 0 and masked, and NEBULA3D backfills them. When comparing, dataset A is exported.
- **Grid**: axes must be plain H, K and L with uniform bins and a bin centred at 0: NEBULA3D puts Q = 0 at the centre of the middle bin. A grid with a bin edge at 0 (such as −2 to 2 in steps of 0.1) is refused, with the binning to reduce with instead (−2.05 to 2.05). Each axis is padded to be symmetric about 0, and symmetry fills the padding where equivalents were measured.
- **File**: a Mantid `MDHistoWorkspace` as NEBULA3D writes its own, so Mantid and other NeXus readers open it too, named like `<file>_sym6mmm.nxs`: the volume in (H, K, L) order, the UB in the oriented lattice, and the source file, symmetry, mask, UB source and uncertainties as attributes of its `nebula3d` group. `errors_squared` is each voxel's variance, propagated from the file's uncertainties; a file without uncertainties gets \|data\|, the √\|data\| NEBULA3D takes as σ, marked as estimated. NEBULA3D's browser build handles up to about 80 M voxels; a 401³ volume (64 M) takes about 25 s to export. Earlier versions of the viewer wrote `/entry/{data, mask, sigma, h_axis, k_axis, l_axis, ub_matrix}`, which NEBULA3D and the viewer still read. See [Method → Export](METHOD.md#export-for-nebula3d).

## Layouts and export

- **Layouts**: *Quad* (2×2), *Focus* (one large view with the other three beside it) and *Single*. In *Focus*, the small views are thumbnails: hovering one highlights it, and clicking it (or Enter) shows it large. Each view's header can focus or maximize it, and double-clicking a header maximizes it. Esc returns.
- **Save PNG** exports a view at 3× resolution. Slice exports include a title, their own colorbar and the HKL grid when it is on, without guides, and are named like the figures of the *Production* tab (`<file>_HK_L0.png`). When comparing, they keep the split and the dataset tags, and name the files ("A demo_300K.nxs · B demo_10K.nxs") under the title.
- **Figure** (the frame-and-colorbar button in a slice's header) opens the slice in the **Production** tab (beside *Views* above the slices), which makes it a figure for a paper. A large preview at paper size (*Fit* or *Actual size*) sits beside the settings (under it on a phone); the slice chooser switches slices, and the settings stay for the session. A region or title you typed stays with its file: another file starts with its own.
  - **Region**: the minimum and maximum of each in-plane axis in its own units (H −10 to 10 r.l.u., say). They start at the view's visible range; *Use current view* resets them. Both ends are needed: an empty one is an error, not 0. With files compared, one typed region serves A, B and all of them. The figure shows exactly that region: data outside it is cut off, and parts of it without data get the no-data colour.
  - **Journal**: choose the publisher, the journal (those with the same rules are listed together), the column, and the full width or 1/2, 1/3 or 1/4 of it (one panel in a row; a share under 3 cm is not offered). This sets the width and the journal's text size (the same for the tick labels and the titles), and brings the lines and the resolution inside its rules. Physical Review and the IUCr journals give a height for lettering, not a size: the text is then set so that capitals are 2 mm high in the chosen font (8.5 pt in Helvetica or Arial, 9 pt in Times New Roman), and changes with the font. The journal's rules are written under the choice, and anything then changed to a value outside them (text, superscripts, lines, dpi, height, width, font) is named; nothing is blocked. *None*, which the tab opens with, has no widths or rules and the default style's text. The widths and rules are [MOTIF](https://github.com/drthyang/motif)'s, from the publishers' author pages: check your journal's own page before submitting.
  - **Same scale in every slice** (off by default): each slice otherwise fills its own page, so at one page width a unit of K is not as long in H–K as in K–L (in a hexagonal crystal it is 1.5 times longer in K–L). Turned on, every slice is drawn at one scale, in mm per Å⁻¹ (per Å for a ΔPDF): the largest at which all of them fit the page you chose, each over its own region. The slice with the least room sets it; the others are smaller than their page allows and centred on it. So the scale changes with any slice's region, and with the page, text and colorbar. The length of a unit of each axis is written under the switch, measured along the axis (in an oblique plane the grid lines stand closer than that: by sin 60° in a hexagonal H–K), and *Fit* shows all the slices at one zoom. The files' description records the scale. A slice whose two axes are in different units (K against an energy) keeps its own, and the panel says so.
  - **Canvas**: the width from the journal or typed (the journal's rules still apply), in cm or in. The height follows from the region's aspect, keeping the plane's metric (a hexagonal cell keeps its 60°), or can be fixed: the plot is then centred on the page, never stretched.
  - **Text, lines and ticks**: the default style has 9 pt tick labels (the numbers of the axes and the colorbar), 10 pt titles (the axes', the colorbar's and the figure's), 0.5 pt lines, and ticks pointing in on the bottom, top and left; *Default style* brings it back, whatever the journal. Both text sizes can be 4 to 12 pt and the lines 0.25 to 2 pt (the HKL grid and the line between compared datasets have a wider dark edge). The ticks can point in or out, on any of the four edges; in an oblique plane inward ticks run along the axes. The numbers are always on the bottom and left; on a small plot only every second, fourth, fifth … tick is labelled, so labels never overlap. Superscripts (10⁴) are 70 % of the tick labels, but at least the journal's smallest size (5 pt where it gives none) and never larger than the tick labels. An axis title or colorbar label longer than its edge is moved onto the page, and a text that still does not fit is named in the panel.
  - **Font**: the fonts [MOTIF](https://github.com/drthyang/motif) offers (macOS's, and the free ones of Google Fonts, IBM Plex and DejaVu), Helvetica by default, or *Other…* for any font by name. The preview, the PNG and the SVG use the font of this computer; one that is not installed is marked, and shows as another font (Safari finds only the system's own). A page cannot read the computer's fonts, so the PDF embeds the 13 free ones themselves, Arimo for Helvetica and Arial, Tinos for Times New Roman, Gelasio for Georgia and DejaVu Sans Mono for Menlo (all with the same letter widths), and a stand-in for the others, which the panel names. Characters a font lacks (the ⁻ of Å⁻¹ in Open Sans, Greek letters in Lato) are taken from Arimo, Tinos or DejaVu Sans Mono in the PDF, as the browser takes them from another font.
  - **Colorbar**: shown or hidden (*Show colorbar*, on by default), right of the plot (the default) or above it, 1.5 mm away. Hidden, it leaves its room to the plot, for panels that share one colorbar, say; the position and label are kept for when it is shown again, and the files' description still records the color scale. It uses the view's vmin, vmax, scale (asinh, lin, log, with ticks where that scale puts them) and colormap, colour for colour with the image, and labels both ends with vmin and vmax. With own color ranges, each dataset shown has its own colorbar under its letter. Its label is the plotted quantity and units from the file (the signal's `long_name` and `units`), else *Intensity (arb. units)*; edit it here.
  - **Raster**: the slice is the figure's only raster, at 1200 dpi by default (300, 600, 2400 or custom): the plot area's size times the dpi in pixels, each pixel the colour of the bin under it, with no smoothing. Where the browser cannot draw that many pixels (iOS: 16.7 million), the dpi is lowered and the panel says so.
  - **Options**: the HKL grid, a title (off by default; with files compared, each choice of datasets shown has its own), and a white or transparent background.
  - **Export**: *Save SVG* (vector axes, ticks, grid and colorbar with live text), *Save PDF* (the same content; vector, at the figure's size, with its fonts embedded; *Prepare PDF* loads them the first time) and *Save PNG* (the whole figure at the chosen dpi, with the resolution in the file). They are named after the dataset, the plane, the fixed axis and its value, and the region along an axis it does not show whole, like `<file>_HK_L0_H-10to10_K-10to10_figure.svg` (`HH0_L` for the plane of [H,H,0] and L). The files' description records the file, slab, symmetry, mask, color scale and region.
- **Remembered settings**: the colormap, scale, click mode (*Navigate* or *Cut*; an armed *Box zoom* is not kept), layout, the view in the fourth place, the I(Q) and line cut options, panel state, folded sections and whether the gesture card has been opened (its dot) are remembered per browser.
