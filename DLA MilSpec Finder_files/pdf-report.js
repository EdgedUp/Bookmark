(function (root) {
  'use strict';

  function pdfAsciiPlain(val) {
    return String(val == null ? '' : val)
      .replace(/\u00b5|\u03bc/g, 'u')
      .replace(/\u03a9/g, 'Ohm')
      .replace(/\u2265/g, '>=')
      .replace(/\u2264/g, '<=')
      .replace(/\u00d7/g, 'x')
      .replace(/\u00b7/g, '|')
      .replace(/\u2014|\u2013/g, '-')
      .replace(/\u2192/g, '->')
      .replace(/\u00b3/g, '3')
      .replace(/\u00b0/g, ' deg')
      .replace(/\u2082/g, '2')
      .replace(/\u2713/g, '[OK]')
      .replace(/\u00b1/g, '+/-')
      .replace(/[^\x20-\x7e]/g, ' ');
  }

  function pdfSanitize(val) {
    return pdfAsciiPlain(val).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  function rgb(hex) {
    var h = String(hex || '#0f172a').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (isNaN(n)) return '0 0 0';
    return (((n >> 16) & 255) / 255).toFixed(3) + ' ' + (((n >> 8) & 255) / 255).toFixed(3) + ' ' + ((n & 255) / 255).toFixed(3);
  }

  function estW(str, fs, fontKey) {
    var plain = pdfAsciiPlain(str);
    if (fontKey === 'F3' || fontKey === 'F4') return plain.length * fs * 0.60;
    var wide = 0;
    for (var i = 0; i < plain.length; i += 1) {
      var ch = plain.charAt(i);
      if (ch === 'i' || ch === 'l' || ch === 'I' || ch === '.' || ch === ',' || ch === ' ' || ch === ':') wide += 0.28;
      else if (ch === 'M' || ch === 'W' || ch === 'm' || ch === 'w' || (ch >= 'A' && ch <= 'Z')) wide += 0.62;
      else wide += 0.50;
    }
    return wide * fs * (fontKey === 'F2' ? 1.05 : 1.0);
  }

  function wrapLines(str, maxW, fs, fontKey) {
    var words = pdfAsciiPlain(str).split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    var lines = [];
    var cur = words[0];
    for (var i = 1; i < words.length; i += 1) {
      var nxt = cur + ' ' + words[i];
      if (estW(nxt, fs, fontKey) <= maxW) cur = nxt;
      else {
        lines.push(cur);
        cur = words[i];
      }
    }
    lines.push(cur);
    return lines;
  }

  function toAsciiBytes(str) {
    var arr = new Uint8Array(str.length);
    for (var i = 0; i < str.length; i += 1) {
      arr[i] = str.charCodeAt(i) & 0x7f;
    }
    return arr;
  }

  function createPdfDoc(opts) {
    var o = opts || {};
    var PAGE_W = o.pageW || 612;
    var PAGE_H = o.pageH || 792;
    var MARGIN = o.margin == null ? 36 : o.margin;
    var MAX_Y = o.maxY || 746;
    var CONTENT_W = PAGE_W - MARGIN * 2;
    var contTitle = o.continuationTitle || 'REPORT';
    var contSub = o.continuationSub || '';

    var doc = {
      PAGE_W: PAGE_W,
      PAGE_H: PAGE_H,
      MARGIN: MARGIN,
      MAX_Y: MAX_Y,
      CONTENT_W: CONTENT_W,
      pages: [],
      curCmds: [],
      curY: MARGIN
    };

    function py(topY) { return +(PAGE_H - topY).toFixed(2); }

    doc.pushPage = function () {
      doc.curCmds = [];
      doc.pages.push(doc.curCmds);
    };

    doc.fillRect = function (x, y, w, h, hex, gs) {
      var bY = +(PAGE_H - y - h).toFixed(2);
      var out = 'q ';
      if (gs) out += '/' + gs + ' gs ';
      out += rgb(hex) + ' rg ' + x.toFixed(2) + ' ' + bY + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re f Q\n';
      doc.curCmds.push(out);
    };

    doc.strokeRect = function (x, y, w, h, hex, lw) {
      var bY = +(PAGE_H - y - h).toFixed(2);
      doc.curCmds.push('q ' + (lw || 0.75).toFixed(2) + ' w ' + rgb(hex) + ' RG ' + x.toFixed(2) + ' ' + bY + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re S Q\n');
    };

    doc.drawLine = function (x1, y1, x2, y2, hex, lw, dash) {
      var dStr = dash ? ('[' + dash + '] 0 d ') : '[] 0 d ';
      doc.curCmds.push('q ' + (lw || 0.75).toFixed(2) + ' w ' + dStr + rgb(hex) + ' RG ' + x1.toFixed(2) + ' ' + py(y1) + ' m ' + x2.toFixed(2) + ' ' + py(y2) + ' l S Q\n');
    };

    doc.drawPolygon = function (pts, strokeHex, lw, fillHex, dash, fillGs) {
      if (!pts.length) return;
      var path = pts.map(function (p, i) {
        return p[0].toFixed(2) + ' ' + py(p[1]) + (i === 0 ? ' m' : ' l');
      }).join(' ') + ' h ';
      if (fillHex) {
        doc.curCmds.push('q /' + (fillGs || 'GS1') + ' gs ' + rgb(fillHex) + ' rg ' + path + 'f Q\n');
      }
      if (strokeHex) {
        var dStr = dash ? ('[' + dash + '] 0 d ') : '[] 0 d ';
        doc.curCmds.push('q ' + (lw || 1.2).toFixed(2) + ' w ' + dStr + rgb(strokeHex) + ' RG ' + path + 'S Q\n');
      }
    };

    doc.drawCircle = function (cx, cy, r, fillHex) {
      var k = +(r * 0.5522847).toFixed(2);
      var y0 = PAGE_H - cy;
      doc.curCmds.push(
        'q ' + rgb(fillHex) + ' rg ' +
        (cx + r).toFixed(2) + ' ' + y0.toFixed(2) + ' m ' +
        (cx + r).toFixed(2) + ' ' + (y0 + k).toFixed(2) + ' ' + (cx + k).toFixed(2) + ' ' + (y0 + r).toFixed(2) + ' ' + cx.toFixed(2) + ' ' + (y0 + r).toFixed(2) + ' c ' +
        (cx - k).toFixed(2) + ' ' + (y0 + r).toFixed(2) + ' ' + (cx - r).toFixed(2) + ' ' + (y0 + k).toFixed(2) + ' ' + (cx - r).toFixed(2) + ' ' + y0.toFixed(2) + ' c ' +
        (cx - r).toFixed(2) + ' ' + (y0 - k).toFixed(2) + ' ' + (cx - k).toFixed(2) + ' ' + (y0 - r).toFixed(2) + ' ' + cx.toFixed(2) + ' ' + (y0 - r).toFixed(2) + ' c ' +
        (cx + k).toFixed(2) + ' ' + (y0 - r).toFixed(2) + ' ' + (cx + r).toFixed(2) + ' ' + (y0 - k).toFixed(2) + ' ' + (cx + r).toFixed(2) + ' ' + y0.toFixed(2) + ' c f Q\n'
      );
    };

    doc.drawText = function (str, x, topBaselineY, fs, fontKey, hex, align) {
      var fk = fontKey || 'F1';
      var tx = x;
      if (align === 'right') tx = x - estW(str, fs, fk);
      else if (align === 'center') tx = x - estW(str, fs, fk) / 2;
      doc.curCmds.push('BT /' + fk + ' ' + fs.toFixed(1) + ' Tf ' + rgb(hex || '#0f172a') + ' rg 1 0 0 1 ' + tx.toFixed(2) + ' ' + py(topBaselineY) + ' Tm (' + pdfSanitize(str) + ') Tj ET\n');
    };

    doc.openContinuationPage = function () {
      doc.pushPage();
      doc.fillRect(0, 0, PAGE_W, 38, '#0f172a');
      doc.fillRect(0, 38, PAGE_W, 2.5, '#10b981');
      doc.drawText(contTitle, MARGIN, 24, 9.5, 'F2', '#f8fafc', 'left');
      doc.drawText(contSub, PAGE_W - MARGIN, 24, 8, 'F1', '#cbd5e1', 'right');
      doc.curY = 52;
    };

    doc.ensureSpace = function (neededPt) {
      if (doc.curY + neededPt > MAX_Y) {
        doc.openContinuationPage();
      }
    };

    doc.sectionHeader = function (numTitle) {
      doc.ensureSpace(28);
      doc.drawText(numTitle, MARGIN, doc.curY + 11, 10.5, 'F2', '#0f172a', 'left');
      doc.drawLine(MARGIN, doc.curY + 15, MARGIN + CONTENT_W, doc.curY + 15, '#cbd5e1', 0.9);
      doc.curY += 22;
    };

    doc.stampFooters = function (leftText) {
      var totalPages = doc.pages.length;
      doc.pages.forEach(function (pgCmds, pIdx) {
        doc.curCmds = pgCmds;
        doc.drawLine(MARGIN, 754, MARGIN + CONTENT_W, 754, '#cbd5e1', 0.6);
        doc.drawText(leftText, MARGIN, 767, 7.0, 'F1', '#64748b', 'left');
        doc.drawText('Page ' + (pIdx + 1) + ' of ' + totalPages, PAGE_W - MARGIN, 767, 7.2, 'F2', '#334155', 'right');
      });
    };

    doc.buildBytes = function () {
      var pages = doc.pages;
      var pageObjStart = 9;
      var pageKids = [];
      for (var pi = 0; pi < pages.length; pi += 1) {
        pageKids.push((pageObjStart + pi * 2) + ' 0 R');
      }

      var objStrings = [];
      objStrings[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
      objStrings[2] = '2 0 obj\n<< /Type /Pages /Kids [' + pageKids.join(' ') + '] /Count ' + pages.length + ' >>\nendobj\n';
      objStrings[3] = '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';
      objStrings[4] = '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n';
      objStrings[5] = '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n';
      objStrings[6] = '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>\nendobj\n';
      objStrings[7] = '7 0 obj\n<< /Type /ExtGState /ca 1 /CA 1 >>\nendobj\n';
      objStrings[8] = '8 0 obj\n<< /Type /ExtGState /ca 0.22 /CA 1 >>\nendobj\n';

      pages.forEach(function (pgCmds, pIdx) {
        var pgObjNum = pageObjStart + pIdx * 2;
        var stObjNum = pgObjNum + 1;
        var streamBody = pgCmds.join('');
        objStrings[pgObjNum] = pgObjNum + ' 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PAGE_W + ' ' + PAGE_H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> /ExtGState << /GS0 7 0 R /GS1 8 0 R >> >> /Contents ' + stObjNum + ' 0 R >>\nendobj\n';
        objStrings[stObjNum] = stObjNum + ' 0 obj\n<< /Length ' + streamBody.length + ' >>\nstream\n' + streamBody + 'endstream\nendobj\n';
      });

      var chunks = [];
      var header = '%PDF-1.4\n%\x25\x25DLA\n';
      chunks.push(toAsciiBytes(header));
      var bytePos = chunks[0].length;
      var offsets = [0];

      for (var oi = 1; oi < objStrings.length; oi += 1) {
        offsets[oi] = bytePos;
        var oBytes = toAsciiBytes(objStrings[oi]);
        chunks.push(oBytes);
        bytePos += oBytes.length;
      }

      var xrefStart = bytePos;
      var xrefLines = ['xref\n', '0 ' + objStrings.length + '\n', '0000000000 65535 f \n'];
      for (var xi = 1; xi < objStrings.length; xi += 1) {
        var offStr = String(offsets[xi]);
        while (offStr.length < 10) offStr = '0' + offStr;
        xrefLines.push(offStr + ' 00000 n \n');
      }
      var trailer = 'trailer\n<< /Size ' + objStrings.length + ' /Root 1 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF\n';
      var tailBytes = toAsciiBytes(xrefLines.join('') + trailer);
      chunks.push(tailBytes);
      bytePos += tailBytes.length;

      var finalPdf = new Uint8Array(bytePos);
      var writePos = 0;
      chunks.forEach(function (ch) {
        finalPdf.set(ch, writePos);
        writePos += ch.length;
      });
      return finalPdf;
    };

    return doc;
  }

  var api = {
    pdfAsciiPlain: pdfAsciiPlain,
    pdfSanitize: pdfSanitize,
    rgb: rgb,
    estW: estW,
    wrapLines: wrapLines,
    createPdfDoc: createPdfDoc
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.PdfReport = api;
})(typeof window !== 'undefined' ? window : globalThis);
