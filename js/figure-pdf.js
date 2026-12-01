// The figure as a PDF: the display list of figure.js layoutFigure() drawn with
// pdf-lib, on a page of the figure's size in pt, so it carries the same content
// as the SVG. Lines, shapes and text are vector; the text is set in the font the
// figure's stands for in a PDF (fonts.js pdfFont), and characters that font lacks
// (the ⁻ of Å⁻¹ in Open Sans, Greek in Lato) in its kind's font, so every one
// (−, ×, Å⁻¹, Δ) is drawn. The weights used are embedded whole. (pdf-lib 1.17.1's
// subsetting drops the outlines of these fonts' glyphs: the text extracts but
// shows blank, so it is not used.)
// The slice is one RGB image of rasterize()'s pixels, marked not to be
// interpolated, so viewers show the bins sharp at any zoom. Pure: the caller
// passes pdf-lib, fontkit and the font files (production-ui.js loads them from
// jsDelivr; the tests from node_modules).

import { SUP_RISE } from './figure.js';
import { paddedFont, pdfFallback, pdfFont } from './fonts.js';

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/**
 * The PDF's bytes. `layout` from layoutFigure(); `raster`: { pixels (RGBA, from
 * rasterize()), width, height }; `lib`: { PDFLib, fontkit }; `fonts`: the font
 * files' bytes, { [key of fonts.js PDF_FONTS]: { regular, bold } }, of the layout's
 * pdfFont() and pdfFallback(). `info`: { title, creator } for the document.
 */
export async function figurePDF(layout, raster, lib, fonts, info = {}) {
  const P = lib.PDFLib;
  const pdf = await P.PDFDocument.create();
  pdf.registerFontkit(lib.fontkit);
  // The text in pieces, each in the font that has its characters, and the fonts and weights they need (no other is embedded).
  const keys = [...new Set([pdfFont(layout.font), pdfFallback(layout.font)])], faces = new Map();
  const face = (key, weight) => {
    const id = `${key} ${weight}`;
    if (!faces.has(id)) {
      const bytes = paddedFont(fonts[key][weight]);
      faces.set(id, { bytes, kit: lib.fontkit.create(bytes), used: false, font: null });
    }
    return faces.get(id);
  };
  const pieces = (text, weight) => {
    const list = [];
    for (const ch of text) {
      const has = keys.find((key) => face(key, weight).kit.hasGlyphForCodePoint(ch.codePointAt(0))) ?? keys[0];
      if (list.at(-1)?.key === has) list.at(-1).text += ch;
      else list.push({ key: has, text: ch });
    }
    return list.map(({ key, text: t }) => ({ face: face(key, weight), text: t }));
  };
  const mark = (items) => {
    for (const it of items) {
      if (it.items) mark(it.items);
      if (it.t === 'text') for (const r of it.runs) for (const p of pieces(r.text, it.bold ? 'bold' : 'regular')) p.face.used = true;
    }
  };
  mark(layout.items);
  for (const x of faces.values()) {
    if (!x.used) continue;
    // Named by the font's PostScript name (no subset tag: the whole font is embedded). No ligatures: their glyphs would
    // not read back as the letters.
    x.font = await pdf.embedFont(x.bytes, { subset: false, customName: x.kit.postscriptName, features: { liga: false, clig: false, dlig: false } });
  }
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
    const size = it.size;
    const parts = it.runs.flatMap((r) => pieces(r.text, it.bold ? 'bold' : 'regular').map((p) => {
      const s = r.sup ? layout.supSize : size, { font } = p.face;
      return { text: p.text, font, size: s, rise: r.sup ? SUP_RISE * layout.fontPt : 0, w: font.widthOfTextAtSize(p.text, s) };
    }));
    const total = parts.reduce((w, p) => w + p.w, 0);
    let dx = it.anchor === 'middle' ? -total / 2 : it.anchor === 'end' ? -total : 0;
    const a = ((it.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    for (const p of parts) {
      // Along the (rotated) baseline by dx, and up from it by the superscript's rise.
      const x = it.x + dx * c + p.rise * s, y = it.y + dx * s - p.rise * c;
      page.drawText(p.text, { x, y: H - y, size: p.size, font: p.font, color: color(it.fill ?? '#000000'), rotate: P.degrees(-(it.rot ?? 0)) });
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
