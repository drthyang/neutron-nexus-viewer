# Changelog

Notable changes to the NeXus Viewer, newest first. The version is package.json's.

## [Unreleased]

### Added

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

- **Production tab: what it opens with.** No journal and a default style: 9 pt tick labels, 10 pt titles, 0.5 pt lines,
  ticks in on the bottom, top and left. It was Nature's single column, 7 pt text and outward ticks on the bottom and
  left. The width is still 89 mm, and a journal still sets its own text size.
- **Production tab: plain black ticks.** Inward ticks have no light edge under them, so they are harder to see where the
  slice is dark.
- **Names of saved slices and figures**: the dataset, the plane, the fixed axis and its value, and the region along an
  axis not shown whole, like `demo_300K_HK_L0_H-10to10_K-10to10_figure.svg`. Regions of one slice had the same name
  before. There is no `=`, and an axis like [H,H,0] is `HH0`, in the names of line cuts too.

### Removed

- **Production tab: the page's own font.** A session that kept it opens in Helvetica.
