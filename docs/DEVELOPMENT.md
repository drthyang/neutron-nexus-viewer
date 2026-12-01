# Development

[← README](../README.md) · [Features](FEATURES.md) · [User guide](USER_GUIDE.md) · [Method](METHOD.md) · [Agent tools](AGENT.md)

## Run and test

There is no build step. Serve the folder and open it:

```bash
python3 -m http.server 8000   # open http://localhost:8000
```

The tests run in Node, against small HDF5 fixtures:

```bash
npm install && npm test
```

CI runs the same tests on every push (`.github/workflows/test.yml`).

## Code layout

| File | Role |
| --- | --- |
| `index.html` | Markup and styles (light variant of the nebula3d design tokens). Sizes are in rem, 10 px at 1×; a script in its head scales the root size on large screens at 100%, and the canvases draw at the same scale |
| `js/app.js` | UI: control panel, views, layouts, interaction, canvas drawing (the slices, and the 1-D plots of I(Q) and the line cut) and the second (comparison) dataset |
| `js/worker.js` | Module worker (one per open dataset): opens the file with h5wasm, holds the volume, answers slice, line cut, mask, isosurface, I(Q), export, reindexing and peak-search requests |
| `js/nexus.js` | Finds the histogram (and its uncertainties) in the file, reads it, and handles the UB matrix and lattice geometry |
| `js/gestures.js` | What the gesture card says, one row per action with its ways as key caps and pointer glyphs, by platform (⌘ or Ctrl) and touch-only devices, after NEBULA3D's `gestures.ts`; and the tap counter for a double-tap (pure functions). Its rows follow `app.js`'s handlers: keep the two in step |
| `js/gesture-card.js` | The gesture card: the **?** beside the click modes, its popover and first-run dot, and the key caps (the wheel hint's ⌘ / Ctrl too) |
| `js/viewzoom.js` | Zoom and pan of a view's window, for the slices and the 1-D plots: the wheel's zoom rate (NEBULA3D's), zooming about a point, panning with the centre kept on the data, and a plot's range under two fingers (pure functions) |
| `js/slab.js` | Slab selection and symmetry-pooled slab averaging (pure functions) |
| `js/cut.js` | Line cuts: the points and band of a cut in a slice, and its symmetry-pooled profile with σ (pure functions) |
| `js/symmetry.js` | Parsing operations, group closure, metric check and integer index maps |
| `js/mask.js` | Coverage-edge erosion and symmetry-outlier masks |
| `js/iso.js` | Origin-aligned coarse binning, orbit means and surface nets |
| `js/powder.js` | I(Q): the \|Q\| metric, shells, and the normalized spherical average with split voxels and propagated uncertainties |
| `js/export.js` | NEBULA3D export: grid plan and padding, full-volume symmetrization, and the file as NEBULA3D writes its own (through `savemd.js`) |
| `js/savemd.js` | The Mantid `MDHistoWorkspace` writer (`SaveMD` version 2, with Mantid's HDF5 types), for the Rigaku reduction, the reindexing and the NEBULA3D export |
| `js/reindex.js` | Reindexing with another UB: ISAW UB files (read and written), the transformation between the indexings, the new grid, and the resampling with propagated σ (pure functions) |
| `js/reindex-ui.js` | The *Reindex with a new UB* dialog; the work runs in dataset A's worker, and the file is written by `savemd.js` |
| `js/ub-refine.js` | Refining a UB against the volume's Bragg peaks: peak search and centring, the fit with the cell constrained to a crystal system, and the s.u. notation (pure functions; the least squares is `rigaku-geometry.js`'s) |
| `js/ub-refine-ui.js` | The *Refine the UB* dialog: the peaks are found in dataset A's worker, the fit runs on the page, and the result goes to `reindex-ui.js` or an ISAW UB file |
| `js/rigaku-format.js` | Rigaku Oxford Diffraction frames: header, TY6 decoding with the header-statistics check, and the CrysAlisPro text files (.par, crystal.ini, datacoll.ini) |
| `js/rigaku-geometry.js` | Kappa-goniometer and detector geometry, Ewald prediction, cells, and the Levenberg-Marquardt fit |
| `js/rigaku-reduce.js` | The reduction: detector mask, 3-D peak search, geometry refinement and gridding |
| `js/rigaku-worker.js` | Module worker that reduces an experiment folder and returns the .nxs file |
| `js/rigaku-map-worker.js` | Module worker for the per-frame work of the reduction (sums, peak search, gridding), started by `rigaku-worker.js` |
| `js/rigaku-pool.js` | The pool that drives those workers and returns their replies in task order |
| `js/rigaku-ui.js` | The *Reduce Rigaku XRD* dialog |
| `js/scale.js` | The color scale (asinh, linear, log), colorbar and axis ticks, shared by the views and the figure (pure functions) |
| `js/journals.js` | What journals ask of a figure, as MOTIF has it (its `src/ui/journals.ts` names the sources): column widths and shares, the text size (from the font's capitals where a journal gives a height), the superscripts' smallest size, and what in a figure is outside the rules (pure functions) |
| `js/figure.js` | The figure for publication: the layout of a region on a page in mm as a display list in pt (axes, ticks, text, the HKL grid, the colorbar right, on top or hidden, with its ticks under each scale and its colours entry for entry with the image), the slice's raster at a dpi (nearest neighbour from the bins), the SVG, and the PNG's dpi (pure functions) |
| `js/figure-pdf.js` | The same display list as a PDF with pdf-lib: the page in pt, the fonts embedded, the slice an image not to be interpolated |
| `js/production-ui.js` | The *Production* tab: the preview, the settings (kept for the session), the SVG and PNG made ahead of the click, and the PDF with its tools and fonts loaded from jsDelivr on the first *Prepare PDF* |
| `js/production-state.js` | What the *Production* tab keeps: the numbers typed in its fields (an empty one is none), and the dataset and slice a typed region or title belongs to |
| `js/view3d.js` | three.js scene, loaded when the 3-D view opens |
| `js/colormaps.js` | Colormap lookup tables (generated) |
| `agent/` | The agent tools and the MCP server (Node only, not loaded by the page): `index.js` is the registry, `workspace.js` holds the open volumes, `tools/` the tools, `png.js` draws slices for a model, `server.js` and `main.js` serve them on stdio. See [AGENT.md](AGENT.md) |

## Fixtures, example data and generated files

These scripts need numpy and h5py, and matplotlib for the colormaps:

- `tools/make_fixtures.py` writes `tests/fixtures/` (a Mantid `MDHistoWorkspace`, a plain `NXdata`, and a NEBULA3D volume and 3D-ΔPDF) and their expected slices, computed by a verbatim copy of the reference `average_slab()`.
- `tools/make_example.py` writes the example: `examples/demo_300K.nxs` and `examples/demo_10K.nxs`, one 101³ synthetic hexagonal crystal (about 1.5 MB each) above and below an ordering transition. Both have Bragg peaks (with thermal diffuse halos at 300 K), M-point short-range-order rods (300 K) or superlattice peaks (10 K), coverage wedges and bright edge voxels.
- `tools/make_colormaps.py` writes `js/colormaps.js` from matplotlib.

`tests/node-worker.js` wraps `node:worker_threads` as a Web Worker, so the tests run the parallel reduction and check that it is bit-identical to the serial one. `tests/rigaku-synth.js` writes synthetic Rigaku frames (a TY6 encoder and a frame writer) and simulates a rotation experiment, with optional air scatter and matching background frames or scans, for `tests/rigaku.test.js`; no real frames are in the repository. `tests/rigaku-local.test.js` decodes every frame of a real experiment and checks it against the header statistics when `RIGAKU_DIR` points at one (`RIGAKU_DIR=/path/to/experiment npm test`); without it, it is skipped.

`docs/screenshot.png` is a capture of the example (`?demo`: 6/mmm averaging and a 1-voxel edge mask) with a line cut along (0.5, 0, L) in the fourth view, at 1440×900 and 1.5× pixel ratio, with "© 2026 Tsung-Han Yang" in the bottom-left corner (in place of the panel's credit line), as on all demo media. `tools/make_screenshot.mjs` writes it with a headless Chrome and a temporary profile (`CHROME` points at another browser binary):

```bash
python3 -m http.server 8000 &
node tools/make_screenshot.mjs http://localhost:8000/?demo docs/screenshot.png
```

`tools/check_figure.mjs` checks the Production tab in a browser: it opens the example, opens the HK slice from its Figure button, sets the region to H, K −10 to 10, and under each color scale checks the exported SVG (the region as typed, the colorbar's ends against the view's vmin and vmax, the width in mm, 7 pt text and 0.5 pt lines, the raster's pixels against the plot area × 1200 dpi), then the PNG's 1200 dpi, the PDF's page size and embedded fonts (fetched from jsDelivr), the colorbar on top and hidden, what choosing a journal sets and which values it names as outside its rules, and on a phone-sized page the settings under the preview and the compared datasets with own ranges. It needs Playwright, which is not a dependency here (`npm i --no-save playwright && npx playwright install`, or `PLAYWRIGHT` pointing at an installed `playwright-core`):

```bash
python3 -m http.server 8000 &
node tools/check_figure.mjs http://localhost:8000/ figure-check webkit   # or chromium, firefox
```

## Dependencies

- [h5wasm](https://github.com/usnistgov/h5wasm) (NIST) reads HDF5 in the worker. It is loaded from jsDelivr at the version pinned in `js/worker.js`, which must match `package.json`, where the tests use it.
- [three.js](https://threejs.org) renders the 3-D view. It is loaded from jsDelivr through the import map in `index.html`.
- [pdf-lib](https://pdf-lib.js.org) 1.17.1 and [@pdf-lib/fontkit](https://github.com/Hopding/fontkit) 1.1.1 (MIT) write the Production tab's PDF, with the fonts [Arimo](https://github.com/googlefonts/arimo) and [Tinos](https://github.com/googlefonts/tinos) (Regular and Bold, from `@expo-google-fonts/arimo` 0.4.3 and `@expo-google-fonts/tinos` 0.4.2) embedded in it. Arimo is © 2020 The Arimo Project Authors and Tinos © The Tinos Project Authors, both under the [SIL Open Font License 1.1](https://openfontlicense.org), which allows embedding them in documents. They are loaded from jsDelivr only on the first *Prepare PDF*, with their SRI hashes checked (`js/production-ui.js`); the versions must match `package.json`, where the tests use them. pdf-lib 1.17.1's font subsets of these fonts are malformed (the text renders blank), so the fonts are embedded whole.

No other runtime dependencies for the page. The agent tools (`agent/`, Node only) also use h5wasm from `package.json` and the [MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) and [zod](https://zod.dev) from npm. The file never leaves the browser; only these libraries (and the PDF fonts) are fetched from the CDN.

## Deployment

GitHub Pages serves the root of `main` (*Deploy from a branch*, `main`, `/ (root)`) at [drthyang.github.io/neutron-nexus-viewer](https://drthyang.github.io/neutron-nexus-viewer/). Every push to `main` redeploys it within about a minute. `.nojekyll` makes Pages serve the files as they are.

**Open in NEBULA3D** posts the exported file to a NEBULA3D tab; the protocol is described in NEBULA3D's `docs/web.md` (*Import from the NeXus Viewer*). When NEBULA3D has this page's origin (both on `drthyang.github.io`), the tab opens with `noopener` and the messages go over a `BroadcastChannel`, so the two tabs run in separate browser processes. Same-site tabs that hold a window reference to each other share a renderer process, and reloading or closing the viewer could then also end a NEBULA3D run. On another origin the viewer keeps the window reference and uses `postMessage`. To test against a local NEBULA3D (`cd web && npm run dev:pyodide`), open the viewer with `?nebula3d=http://localhost:5173/` (the `postMessage` path); NEBULA3D accepts localhost senders only in its dev server. To test the `BroadcastChannel` path, serve NEBULA3D's Pages build (`npm run build:pages`, `web/dist` as `/nebula3d/`) and this repository from one local server, and open `?nebula3d=/nebula3d/`.

Pages lets browsers cache files for 10 minutes. `index.html` therefore loads `js/app.js` with its own `Last-Modified` date as a query string, so a freshly deployed page never runs with an older cached `app.js`. The other modules are loaded by plain relative URLs.
