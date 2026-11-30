// The figure as a PDF: the display list of figure.js layoutFigure() drawn with
// pdf-lib, on a page of the figure's size in pt, so it carries the same content
// as the SVG. Lines, shapes and text are vector; the text is set in Arimo or
// Tinos (metric-compatible with Arial and Times), embedded whole, so every glyph
// (−, ×, Å⁻¹, Δ) is in the file. (pdf-lib 1.17.1's subsetting drops the outlines
// of these fonts' glyphs: the text extracts but shows blank, so it is not used.)
// The slice is one RGB image of rasterize()'s pixels, marked not to be
// interpolated, so viewers show the bins sharp at any zoom. Pure: the caller
// passes pdf-lib, fontkit and the font files (production-ui.js loads them from
// jsDelivr; the tests from node_modules).

import { FONTS, SUP_RISE, SUP_SCALE } from './figure.js';

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/**
 * The PDF's bytes. `layout` from layoutFigure(); `raster`: { pixels (RGBA, from
 * rasterize()), width, height }; `lib`: { PDFLib, fontkit }; `fonts`: { sans:
 * { regular, bold }, serif: { regular, bold } } as font file bytes (only the
 * layout's font family is read). `info`: { title, creator } for the document.
 */
export async function figurePDF(layout, raster, lib, fonts, info = {}) {
  const P = lib.PDFLib;
  const pdf = await P.PDFDocument.create();
  pdf.registerFontkit(lib.fontkit);
  const family = fonts[FONTS[layout.font].pdf];
  // Named by the font's PostScript name (no subset tag: the whole font is embedded).
  const embed = (bytes) => pdf.embedFont(bytes, { subset: false, customName: lib.fontkit.create(bytes).postscriptName });
  const regular = await embed(family.regular);
  const bold = await embed(family.bold);
  pdf.setTitle(info.title ?? 'Figure');
  pdf.setSubject(layout.description);
  pdf.setCreator(info.creator ?? 'NeXus Viewer');
  pdf.setProducer(`NeXus Viewer with pdf-lib`);
  const H = layout.heightPt, page = pdf.addPage([layout.widthPt, H]);
  const color = (hex) => P.rgb(...rgbOf(hex));
  // Our coordinates are pt with y down from the top-left corner; the PDF's, y up from the bottom-left.
  const pathD = (points, closed) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('') + (closed ? 'Z' : '');

  const draw = (it) => {
    switch (it.t) {
      case 'g':
        it.items.forEach(draw);
        return;
      case 'rect':
        page.drawRectangle({
          x: it.x, y: H - it.y - it.h, width: it.w, height: it.h,
          ...(it.fill && it.fill !== 'none' ? { color: color(it.fill) } : {}),
          ...(it.stroke ? { borderColor: color(it.stroke), borderWidth: it.width } : {}),
        });
        return;
      case 'poly':
        page.drawSvgPath(pathD(it.pts, true), {
          x: 0, y: H,
          ...(it.fill && it.fill !== 'none' ? { color: color(it.fill) } : {}),
          ...(it.stroke ? { borderColor: color(it.stroke), borderWidth: it.width } : {}),
        });
        return;
      case 'segs':
        for (const [[x0, y0], [x1, y1]] of it.segs) {
          page.drawLine({ start: { x: x0, y: H - y0 }, end: { x: x1, y: H - y1 }, thickness: it.width, color: color(it.stroke), opacity: it.opacity ?? 1, lineCap: P.LineCapStyle.Butt });
        }
        return;
      case 'bands':
        for (const { t, rgb } of it.bands) {
          const c = P.rgb(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
          if (it.dir === 'up') page.drawRectangle({ x: it.x, y: H - it.y - (1 - t) * it.h, width: it.w, height: (1 - t) * it.h, color: c });
          else page.drawRectangle({ x: it.x + t * it.w, y: H - it.y - it.h, width: (1 - t) * it.w, height: it.h, color: c });
        }
        return;
      case 'text':
        drawText(it);
        return;
      case 'raster':
        drawRaster(it);
        return;
      default:
        throw new Error(`unknown item ${it.t}`);
    }
  };

  function drawText(it) {
    const font = it.bold ? bold : regular, size = layout.fontPt;
    const parts = it.runs.map((r) => {
      const s = r.sup ? SUP_SCALE * size : size;
      return { text: r.text, size: s, rise: r.sup ? SUP_RISE * size : 0, w: font.widthOfTextAtSize(r.text, s) };
    });
    const total = parts.reduce((w, p) => w + p.w, 0);
    let dx = it.anchor === 'middle' ? -total / 2 : it.anchor === 'end' ? -total : 0;
    const a = ((it.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    for (const p of parts) {
      // Along the (rotated) baseline by dx, and up from it by the superscript's rise.
      const x = it.x + dx * c + p.rise * s, y = it.y + dx * s - p.rise * c;
      page.drawText(p.text, { x, y: H - y, size: p.size, font, color: color(it.fill ?? '#000000'), rotate: P.degrees(-(it.rot ?? 0)) });
      dx += p.w;
    }
  }

  function drawRaster(it) {
    if (!raster) return;
    const { width, height, pixels } = raster, rgb = new Uint8Array(width * height * 3);
    // Outside the region (an oblique plane's corners) the pixels are transparent; the clip hides them.
    for (let i = 0, o = 0; i < width * height; i++, o += 3) {
      const a = pixels[4 * i + 3];
      rgb[o] = a ? pixels[4 * i] : 255; rgb[o + 1] = a ? pixels[4 * i + 1] : 255; rgb[o + 2] = a ? pixels[4 * i + 2] : 255;
    }
    const stream = pdf.context.flateStream(rgb, {
      Type: 'XObject', Subtype: 'Image', Width: width, Height: height,
      ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Interpolate: false,
    });
    const name = page.node.newXObject('Slice', pdf.context.register(stream));
    const [first, ...rest] = it.clip;
    page.pushOperators(
      P.pushGraphicsState(),
      P.moveTo(first[0], H - first[1]),
      ...rest.map(([x, y]) => P.lineTo(x, H - y)),
      P.closePath(), P.clip(), P.endPath(),
      P.concatTransformationMatrix(it.w, 0, 0, it.h, it.x, H - it.y - it.h),
      P.drawObject(name),
      P.popGraphicsState(),
    );
  }

  layout.items.forEach(draw);
  return pdf.save({ useObjectStreams: false });
}
