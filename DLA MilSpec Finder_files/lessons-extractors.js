/*
 * DLA MilSpec Finder — Lessons Learned Binary/Office/PDF Extractors & ZIP Engine
 * Pure UMD module (zero DOM requirement, zero innerHTML sinks).
 */
(function (root, factory) {
  'use strict';
  var sync = (typeof module !== 'undefined' && module.exports)
    ? require('./lessons-sync.js')
    : (root && root.LessonsSync);
  var api = factory(sync);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LessonsExtractors = api;
  }
}(typeof window !== 'undefined' ? window : globalThis, function (sync) {
  'use strict';

  var encodeUtf8Bytes = sync && sync.encodeUtf8Bytes ? sync.encodeUtf8Bytes : function (str) {
    var s = String(str == null ? '' : str);
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
    var utf8 = unescape(encodeURIComponent(s));
    var out = new Uint8Array(utf8.length);
    for (var i = 0; i < utf8.length; i += 1) out[i] = utf8.charCodeAt(i);
    return out;
  };
  var toUint8Array = sync && sync.toUint8Array ? sync.toUint8Array : function (data) {
    if (data instanceof Uint8Array) return data;
    if (typeof ArrayBuffer !== 'undefined' && data instanceof ArrayBuffer) return new Uint8Array(data);
    if (data && typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    if (typeof data === 'string') return encodeUtf8Bytes(data);
    if (Array.isArray(data)) return new Uint8Array(data);
    return new Uint8Array(0);
  };

  var CRC32_TABLE = null;

  function getCrc32Table() {
    if (CRC32_TABLE) return CRC32_TABLE;
    var tbl = new Uint32Array(256);
    for (var i = 0; i < 256; i += 1) {
      var c = i;
      for (var k = 0; k < 8; k += 1) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      tbl[i] = c >>> 0;
    }
    CRC32_TABLE = tbl;
    return tbl;
  }

  function crc32Bytes(u8) {
    var bytes = toUint8Array(u8);
    var table = getCrc32Table();
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i += 1) {
      crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function sanitizeZipEntryName(rawName, usedNamesMap) {
    var cleaned = String(rawName == null ? '' : rawName)
      .replace(/[\x00-\x1f\x7f]/g, '')
      .replace(/\\/g, '/')
      .replace(/^[a-zA-Z]:\/+/, '')
      .replace(/^\/+/, '');
    var parts = cleaned.split('/').filter(function (seg) {
      return seg && seg !== '.' && seg !== '..';
    });
    var safePath = parts.join('/') || 'file.bin';
    if (!usedNamesMap) return safePath;
    var lower = safePath.toLowerCase();
    if (!usedNamesMap[lower]) {
      usedNamesMap[lower] = true;
      return safePath;
    }
    var m = /^(.*?)(\.[^./]+)$/.exec(safePath);
    var stem = m ? m[1] : safePath;
    var ext = m ? m[2] : '';
    var counter = 2;
    var candidate = stem + ' (' + counter + ')' + ext;
    while (usedNamesMap[candidate.toLowerCase()]) {
      counter += 1;
      candidate = stem + ' (' + counter + ')' + ext;
    }
    usedNamesMap[candidate.toLowerCase()] = true;
    return candidate;
  }

  function buildZipArchive(entries) {
    var list = Array.isArray(entries) ? entries : [];
    var now = new Date();
    var year = Math.max(1980, now.getFullYear());
    var dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
    var dosDate = (((year - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

    var usedNames = {};
    var prepared = [];
    var localTotal = 0;
    var cdTotal = 0;

    for (var i = 0; i < list.length; i += 1) {
      var ent = list[i];
      if (!ent) continue;
      var safeName = sanitizeZipEntryName(ent.name, usedNames);
      var nameBytes = encodeUtf8Bytes(safeName);
      var dataBytes = toUint8Array(ent.data);
      var crc = crc32Bytes(dataBytes);
      prepared.push({
        nameBytes: nameBytes,
        dataBytes: dataBytes,
        crc: crc,
        offset: localTotal
      });
      localTotal += 30 + nameBytes.length + dataBytes.length;
      cdTotal += 46 + nameBytes.length;
    }

    var totalBytes = localTotal + cdTotal + 22;
    var out = new Uint8Array(totalBytes);
    var dv = new DataView(out.buffer);
    var cursor = 0;

    for (var j = 0; j < prepared.length; j += 1) {
      var item = prepared[j];
      dv.setUint32(cursor, 0x04034b50, true);
      dv.setUint16(cursor + 4, 20, true);
      dv.setUint16(cursor + 6, 0x0800, true);
      dv.setUint16(cursor + 8, 0, true);
      dv.setUint16(cursor + 10, dosTime, true);
      dv.setUint16(cursor + 12, dosDate, true);
      dv.setUint32(cursor + 14, item.crc, true);
      dv.setUint32(cursor + 18, item.dataBytes.length, true);
      dv.setUint32(cursor + 22, item.dataBytes.length, true);
      dv.setUint16(cursor + 26, item.nameBytes.length, true);
      dv.setUint16(cursor + 28, 0, true);
      cursor += 30;
      out.set(item.nameBytes, cursor);
      cursor += item.nameBytes.length;
      out.set(item.dataBytes, cursor);
      cursor += item.dataBytes.length;
    }

    var cdStart = cursor;
    for (var k = 0; k < prepared.length; k += 1) {
      var cdItem = prepared[k];
      dv.setUint32(cursor, 0x02014b50, true);
      dv.setUint16(cursor + 4, 20, true);
      dv.setUint16(cursor + 6, 20, true);
      dv.setUint16(cursor + 8, 0x0800, true);
      dv.setUint16(cursor + 10, 0, true);
      dv.setUint16(cursor + 12, dosTime, true);
      dv.setUint16(cursor + 14, dosDate, true);
      dv.setUint32(cursor + 16, cdItem.crc, true);
      dv.setUint32(cursor + 20, cdItem.dataBytes.length, true);
      dv.setUint32(cursor + 24, cdItem.dataBytes.length, true);
      dv.setUint16(cursor + 28, cdItem.nameBytes.length, true);
      dv.setUint16(cursor + 30, 0, true);
      dv.setUint16(cursor + 32, 0, true);
      dv.setUint16(cursor + 34, 0, true);
      dv.setUint16(cursor + 36, 0, true);
      dv.setUint32(cursor + 38, 0, true);
      dv.setUint32(cursor + 42, cdItem.offset, true);
      cursor += 46;
      out.set(cdItem.nameBytes, cursor);
      cursor += cdItem.nameBytes.length;
    }

    dv.setUint32(cursor, 0x06054b50, true);
    dv.setUint16(cursor + 4, 0, true);
    dv.setUint16(cursor + 6, 0, true);
    dv.setUint16(cursor + 8, prepared.length, true);
    dv.setUint16(cursor + 10, prepared.length, true);
    dv.setUint32(cursor + 12, cdTotal, true);
    dv.setUint32(cursor + 16, cdStart, true);
    dv.setUint16(cursor + 20, 0, true);
    return out;
  }

  function parseZipEntries(u8) {
    var bytes = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8 || []);
    if (bytes.length < 22) return [];
    var minOff = Math.max(0, bytes.length - 65557);
    var eocdOff = -1;
    for (var i = bytes.length - 22; i >= minOff; i -= 1) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
        var cmtLen = bytes[i + 20] | (bytes[i + 21] << 8);
        if (i + 22 + cmtLen === bytes.length) {
          eocdOff = i;
          break;
        }
      }
    }
    if (eocdOff === -1) return [];
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var cdSize = dv.getUint32(eocdOff + 12, true);
    var cdOffset = dv.getUint32(eocdOff + 16, true);
    if (cdOffset + cdSize > bytes.length) return [];

    var dec = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
    var entries = [];
    var pos = cdOffset;
    var cdEnd = cdOffset + cdSize;
    while (pos + 46 <= cdEnd) {
      if (dv.getUint32(pos, true) !== 0x02014b50) break;
      var compMethod = dv.getUint16(pos + 10, true);
      var compSize = dv.getUint32(pos + 20, true);
      var fnameLen = dv.getUint16(pos + 28, true);
      var extraLen = dv.getUint16(pos + 30, true);
      var commentLen = dv.getUint16(pos + 32, true);
      var localOff = dv.getUint32(pos + 42, true);
      if (pos + 46 + fnameLen > cdEnd) break;
      var nameBytes = bytes.subarray(pos + 46, pos + 46 + fnameLen);
      var name = dec ? dec.decode(nameBytes) : Array.prototype.map.call(nameBytes, function (b) { return String.fromCharCode(b); }).join('');
      pos += 46 + fnameLen + extraLen + commentLen;

      if (localOff + 30 <= bytes.length && dv.getUint32(localOff, true) === 0x04034b50) {
        var locNameLen = dv.getUint16(localOff + 26, true);
        var locExtraLen = dv.getUint16(localOff + 28, true);
        var dataStart = localOff + 30 + locNameLen + locExtraLen;
        var dataEnd = dataStart + compSize;
        if (dataStart >= 0 && dataEnd <= bytes.length) {
          entries.push({
            name: name,
            compression: compMethod,
            data: bytes.subarray(dataStart, dataEnd)
          });
        }
      }
    }
    return entries;
  }

  function inflateRawBytes(compBytes, compression) {
    if (compression === 0) return Promise.resolve(compBytes);
    if (compression !== 8) {
      return Promise.reject(new Error('Unsupported ZIP compression method: ' + compression));
    }
    if (typeof DecompressionStream !== 'undefined' && typeof ReadableStream !== 'undefined' && typeof Response !== 'undefined') {
      try {
        var stream = new ReadableStream({
          start: function (controller) {
            controller.enqueue(compBytes);
            controller.close();
          }
        }).pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(stream).arrayBuffer().then(function (buf) {
          return new Uint8Array(buf);
        });
      } catch (err) {
        return Promise.reject(err);
      }
    }
    if (typeof require === 'function') {
      try {
        var zlib = require('zlib');
        var outBuf = zlib.inflateRawSync(compBytes);
        return Promise.resolve(new Uint8Array(outBuf.buffer, outBuf.byteOffset, outBuf.byteLength));
      } catch (zErr) {
        return Promise.reject(zErr);
      }
    }
    return Promise.reject(new Error('Deflate decompression unavailable in this environment'));
  }

  function decodeXmlEntities(str) {
    return String(str || '')
      .replace(/&#x([0-9a-fA-F]+);/g, function (_m, hex) { return String.fromCodePoint(parseInt(hex, 16)); })
      .replace(/&#(\d+);/g, function (_m, dec) { return String.fromCodePoint(parseInt(dec, 10)); })
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function extractXmlParagraphs(xmlStr) {
    var s = String(xmlStr || '');
    if (!s) return '';
    if (typeof DOMParser !== 'undefined') {
      try {
        var doc = new DOMParser().parseFromString(s, 'application/xml');
        if (doc && !doc.querySelector('parsererror')) {
          var all = doc.getElementsByTagName('*');
          var lines = [];
          for (var i = 0; i < all.length; i += 1) {
            var node = all[i];
            if (node.localName === 'p') {
              var sub = node.getElementsByTagName('*');
              var chunks = [];
              for (var j = 0; j < sub.length; j += 1) {
                if (sub[j].localName === 't' && sub[j].textContent) {
                  chunks.push(sub[j].textContent);
                }
              }
              var line = chunks.join('').replace(/\s+/g, ' ').trim();
              if (line) lines.push(line);
            }
          }
          if (lines.length) return lines.join('\n');
        }
      } catch (_domErr) { /* fall back to regex parser */ }
    }
    var outLines = [];
    var pRe = /<(?:\w+:)?p\b[^>]*>([\s\S]*?)<\/(?:\w+:)?p>/g;
    var pMatch;
    while ((pMatch = pRe.exec(s)) !== null) {
      var tRe = /<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g;
      var tMatch;
      var tChunks = [];
      while ((tMatch = tRe.exec(pMatch[1])) !== null) {
        tChunks.push(decodeXmlEntities(tMatch[1]));
      }
      var cleaned = tChunks.join('').replace(/\s+/g, ' ').trim();
      if (cleaned) outLines.push(cleaned);
    }
    return outLines.join('\n');
  }

  function extractDocxPagesFromXml(xmlStr) {
    var s = String(xmlStr || '');
    if (!s) return [{ slide_or_page: 1, text: '(Empty document)' }];
    if (typeof DOMParser !== 'undefined') {
      try {
        var doc = new DOMParser().parseFromString(s, 'application/xml');
        if (doc && !doc.querySelector('parsererror')) {
          var pages = [[]];
          var all = doc.getElementsByTagName('*');
          for (var i = 0; i < all.length; i += 1) {
            var node = all[i];
            if (node.localName === 'p') {
              var sub = node.getElementsByTagName('*');
              var pChunks = [];
              for (var j = 0; j < sub.length; j += 1) {
                var sn = sub[j];
                if (sn.localName === 't' && sn.textContent) {
                  pChunks.push(sn.textContent);
                } else if (sn.localName === 'br') {
                  var bType = sn.getAttribute('w:type') || sn.getAttribute('type') || '';
                  if (bType === 'page') {
                    var before = pChunks.join('').replace(/\s+/g, ' ').trim();
                    if (before) { pages[pages.length - 1].push(before); pChunks = []; }
                    pages.push([]);
                  }
                } else if (sn.localName === 'lastRenderedPageBreak') {
                  var beforeLb = pChunks.join('').replace(/\s+/g, ' ').trim();
                  if (beforeLb) { pages[pages.length - 1].push(beforeLb); pChunks = []; }
                  if (pages[pages.length - 1].length) pages.push([]);
                }
              }
              var line = pChunks.join('').replace(/\s+/g, ' ').trim();
              if (line) pages[pages.length - 1].push(line);
            }
          }
          var domOut = [];
          for (var k = 0; k < pages.length; k += 1) {
            var joined = pages[k].join('\n').trim();
            if (joined || k === 0) domOut.push({ slide_or_page: k + 1, text: joined || '(Empty document)' });
          }
          return domOut;
        }
      } catch (_domErr) { /* fall back */ }
    }
    var rawChunks = s.split(/<(?:w:)?(?:br\b[^>]*type=["']page["'][^>]*|lastRenderedPageBreak\b[^>]*)\/?>/i);
    var fbOut = [];
    for (var pIdx = 0; pIdx < rawChunks.length; pIdx += 1) {
      var pgTxt = extractXmlParagraphs(rawChunks[pIdx]);
      if (pgTxt || pIdx === 0) {
        fbOut.push({ slide_or_page: pIdx + 1, text: pgTxt || '(Empty document)' });
      }
    }
    return fbOut;
  }

  function decodeZipEntryText(entry) {
    if (!entry || !entry.data || entry.data.length > 15 * 1024 * 1024) {
      return Promise.resolve('');
    }
    return inflateRawBytes(entry.data, entry.compression).then(function (u8) {
      if (u8.length > 15 * 1024 * 1024) return '';
      if (typeof TextDecoder !== 'undefined') {
        return new TextDecoder('utf-8').decode(u8);
      }
      var out = '';
      for (var i = 0; i < u8.length; i += 1) out += String.fromCharCode(u8[i]);
      return out;
    }).catch(function () {
      return '';
    });
  }

  function resolveZipRelTarget(baseDir, target) {
    var tgt = String(target || '').trim().replace(/\\/g, '/');
    if (!tgt) return '';
    if (tgt.charAt(0) === '/') return tgt.replace(/^\/+/, '');
    var rawParts = (baseDir ? (baseDir + '/' + tgt) : tgt).split('/');
    var stack = [];
    for (var i = 0; i < rawParts.length; i += 1) {
      var seg = rawParts[i];
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        if (stack.length) stack.pop();
      } else {
        stack.push(seg);
      }
    }
    return stack.join('/');
  }

  function parseRelsXml(xmlStr, baseDir) {
    var s = String(xmlStr || '');
    var rels = [];
    if (!s) return rels;
    var relRe = /<(?:\w+:)?Relationship\b([^>]*?)\/?>/gi;
    var m;
    while ((m = relRe.exec(s)) !== null) {
      var attrs = m[1] || '';
      var idM = /\bId\s*=\s*["']([^"']+)["']/i.exec(attrs);
      var typeM = /\bType\s*=\s*["']([^"']+)["']/i.exec(attrs);
      var tgtM = /\bTarget\s*=\s*["']([^"']+)["']/i.exec(attrs);
      if (idM && tgtM) {
        rels.push({
          id: decodeXmlEntities(idM[1]),
          type: typeM ? decodeXmlEntities(typeM[1]) : '',
          target: resolveZipRelTarget(baseDir, decodeXmlEntities(tgtM[1]))
        });
      }
    }
    return rels;
  }

  function parsePresentationSlideRIds(xmlStr) {
    var s = String(xmlStr || '');
    var rids = [];
    if (!s) return rids;
    var sldRe = /<(?:\w+:)?sldId\b([^>]*?)\/?>/gi;
    var m;
    while ((m = sldRe.exec(s)) !== null) {
      var attrs = m[1] || '';
      var ridM = /\b[a-zA-Z_][\w-]*:id\s*=\s*["']([^"']+)["']/i.exec(attrs);
      if (ridM && ridM[1]) {
        rids.push(decodeXmlEntities(ridM[1]));
      }
    }
    return rids;
  }

  function extractPptxTextFromBytes(u8) {
    var entries = parseZipEntries(u8);
    if (!entries.length) return Promise.resolve([]);
    var entryMap = {};
    var lowerEntryMap = {};
    var slidesByNum = [];
    var notesMap = {};
    entries.forEach(function (ent) {
      if (!ent || !ent.name) return;
      entryMap[ent.name] = ent;
      lowerEntryMap[ent.name.toLowerCase()] = ent;
      var sm = /^ppt\/slides\/slide(\d+)\.xml$/i.exec(ent.name);
      if (sm) slidesByNum.push({ num: parseInt(sm[1], 10), entry: ent });
      var nm = /^ppt\/notesSlides\/notesSlide(\d+)\.xml$/i.exec(ent.name);
      if (nm) notesMap[parseInt(nm[1], 10)] = ent;
    });
    if (!slidesByNum.length) return Promise.resolve([]);
    slidesByNum.sort(function (a, b) { return a.num - b.num; });

    function resolveEntry(pathStr) {
      if (!pathStr) return null;
      return entryMap[pathStr] || lowerEntryMap[String(pathStr).toLowerCase()] || null;
    }

    var presEnt = resolveEntry('ppt/presentation.xml');
    var presRelsEnt = resolveEntry('ppt/_rels/presentation.xml.rels');
    var orderPromise = (presEnt && presRelsEnt)
      ? Promise.all([decodeZipEntryText(presEnt), decodeZipEntryText(presRelsEnt)]).then(function (xmlPair) {
          var rels = parseRelsXml(xmlPair[1], 'ppt');
          var idToTarget = {};
          rels.forEach(function (r) {
            if (/\/slide$/i.test(r.type) || /^ppt\/slides\//i.test(r.target)) {
              idToTarget[r.id] = r.target;
            }
          });
          var rids = parsePresentationSlideRIds(xmlPair[0]);
          var ordered = [];
          var seen = {};
          rids.forEach(function (rid) {
            var tgt = idToTarget[rid];
            var ent = resolveEntry(tgt);
            if (ent && !seen[ent.name]) {
              seen[ent.name] = true;
              var mOrig = /^ppt\/slides\/slide(\d+)\.xml$/i.exec(ent.name);
              ordered.push({ num: mOrig ? parseInt(mOrig[1], 10) : null, entry: ent });
            }
          });
          slidesByNum.forEach(function (it) {
            if (!seen[it.entry.name]) {
              seen[it.entry.name] = true;
              ordered.push(it);
            }
          });
          return ordered;
        }).catch(function () {
          return slidesByNum;
        })
      : Promise.resolve(slidesByNum);

    return orderPromise.then(function (orderedSlides) {
      if (!orderedSlides.length) return [];
      var pages = [];
      return orderedSlides.reduce(function (chain, item, idx) {
        var seqNum = idx + 1;
        return chain.then(function () {
          return decodeZipEntryText(item.entry).then(function (slideXml) {
            var slideText = extractXmlParagraphs(slideXml);
            var baseName = item.entry.name.split('/').pop();
            var slideRelsEnt = resolveEntry('ppt/slides/_rels/' + baseName + '.rels');
            var noteEntPromise;
            if (slideRelsEnt) {
              noteEntPromise = decodeZipEntryText(slideRelsEnt).then(function (sRelsXml) {
                var sRels = parseRelsXml(sRelsXml, 'ppt/slides');
                for (var rIdx = 0; rIdx < sRels.length; rIdx += 1) {
                  if (/\/notesSlide$/i.test(sRels[rIdx].type)) {
                    var found = resolveEntry(sRels[rIdx].target);
                    if (found) return found;
                  }
                }
                return null;
              });
            } else {
              noteEntPromise = Promise.resolve(item.num ? (notesMap[item.num] || null) : null);
            }

            return noteEntPromise.then(function (noteEnt) {
              if (!noteEnt) {
                pages.push({ slide_or_page: seqNum, text: slideText || '(Empty slide)' });
                return;
              }
              return decodeZipEntryText(noteEnt).then(function (noteXml) {
                var rawNotes = extractXmlParagraphs(noteXml);
                var origStr = item.num ? String(item.num) : '';
                var noteLines = rawNotes ? rawNotes.split('\n').filter(function (ln) {
                  var tr = ln.trim();
                  return tr && tr !== String(seqNum) && (!origStr || tr !== origStr);
                }) : [];
                var notesPart = noteLines.length ? ('\n[Speaker Notes] ' + noteLines.join(' ')) : '';
                var combined = (slideText + notesPart).trim();
                pages.push({ slide_or_page: seqNum, text: combined || '(Empty slide)' });
              });
            });
          });
        });
      }, Promise.resolve()).then(function () {
        return pages;
      });
    }).catch(function () {
      return [];
    });
  }

  function extractDocxTextFromBytes(u8) {
    var entries = parseZipEntries(u8);
    if (!entries.length) return Promise.resolve([]);
    var docEntry = null;
    for (var i = 0; i < entries.length; i += 1) {
      if (entries[i].name === 'word/document.xml') {
        docEntry = entries[i];
        break;
      }
    }
    if (!docEntry) return Promise.resolve([]);
    return decodeZipEntryText(docEntry).then(function (xmlStr) {
      if (!xmlStr) return [];
      return extractDocxPagesFromXml(xmlStr);
    }).catch(function () {
      return [];
    });
  }

  function inflateZlibBytes(compBytes) {
    if (typeof DecompressionStream !== 'undefined' && typeof ReadableStream !== 'undefined' && typeof Response !== 'undefined') {
      try {
        var stream = new ReadableStream({
          start: function (controller) {
            controller.enqueue(compBytes);
            controller.close();
          }
        }).pipeThrough(new DecompressionStream('deflate'));
        return new Response(stream).arrayBuffer().then(function (buf) {
          return new Uint8Array(buf);
        }).catch(function (streamErr) {
          if (typeof require === 'function') {
            var zlibFallback = require('zlib');
            var outFallback = zlibFallback.inflateSync(compBytes);
            return new Uint8Array(outFallback.buffer, outFallback.byteOffset, outFallback.byteLength);
          }
          return Promise.reject(streamErr);
        });
      } catch (err) {
        return Promise.reject(err);
      }
    }
    if (typeof require === 'function') {
      try {
        var zlib = require('zlib');
        var outBuf = zlib.inflateSync(compBytes);
        return Promise.resolve(new Uint8Array(outBuf.buffer, outBuf.byteOffset, outBuf.byteLength));
      } catch (zErr) {
        return Promise.reject(zErr);
      }
    }
    return Promise.reject(new Error('Zlib decompression unavailable in this environment'));
  }

  function decodePdfLiteralString(raw) {
    var s = String(raw || '');
    var out = '';
    for (var i = 0; i < s.length; i += 1) {
      var ch = s.charAt(i);
      if (ch !== '\\') {
        out += ch;
        continue;
      }
      i += 1;
      if (i >= s.length) break;
      var esc = s.charAt(i);
      if (esc === 'n') out += '\n';
      else if (esc === 'r') out += ' ';
      else if (esc === 't') out += ' ';
      else if (esc === 'b') out += '';
      else if (esc === 'f') out += ' ';
      else if (esc === '(' || esc === ')' || esc === '\\') out += esc;
      else if (esc >= '0' && esc <= '7') {
        var oct = esc;
        if (i + 1 < s.length && s.charAt(i + 1) >= '0' && s.charAt(i + 1) <= '7') {
          oct += s.charAt(i + 1);
          i += 1;
          if (i + 1 < s.length && s.charAt(i + 1) >= '0' && s.charAt(i + 1) <= '7') {
            oct += s.charAt(i + 1);
            i += 1;
          }
        }
        var code = parseInt(oct, 8);
        if (code >= 32) out += String.fromCharCode(code);
      } else if (esc === '\r' && i + 1 < s.length && s.charAt(i + 1) === '\n') {
        i += 1;
      } else if (esc !== '\n' && esc !== '\r') {
        out += esc;
      }
    }
    return out;
  }

  function hexCodeUnitsToString(hexStr) {
    var clean = String(hexStr || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
    if (!clean) return '';
    if (clean.length % 2 === 1) clean = '0' + clean;
    if (clean.length === 2) {
      var code1 = parseInt(clean, 16);
      return code1 > 0 ? String.fromCharCode(code1) : '';
    }
    var out = '';
    for (var i = 0; i + 3 < clean.length; i += 4) {
      var code = parseInt(clean.slice(i, i + 4), 16);
      if (code > 0) out += String.fromCharCode(code);
    }
    if (!out && clean.length % 4 === 2) {
      var tail = parseInt(clean.slice(-2), 16);
      if (tail > 0) out += String.fromCharCode(tail);
    }
    return out;
  }

  function parsePdfToUnicodeMap(cmapStr) {
    var s = String(cmapStr || '');
    var map = {};
    if (!s || (s.indexOf('beginbfchar') === -1 && s.indexOf('beginbfrange') === -1)) {
      return map;
    }

    var bfcharRe = /\bbeginbfchar\b([\s\S]*?)\bendbfchar\b/g;
    var secMatch;
    while ((secMatch = bfcharRe.exec(s)) !== null) {
      var pairRe = /<([0-9a-fA-F\s]+)>\s*<([0-9a-fA-F\s]+)>/g;
      var pm;
      while ((pm = pairRe.exec(secMatch[1])) !== null) {
        var srcHex = pm[1].replace(/\s+/g, '').toLowerCase();
        var dstStr = hexCodeUnitsToString(pm[2]);
        if (srcHex && dstStr) {
          if (srcHex.length % 2 === 1) srcHex = '0' + srcHex;
          map[srcHex] = dstStr;
        }
      }
    }

    var bfrangeRe = /\bbeginbfrange\b([\s\S]*?)\bendbfrange\b/g;
    while ((secMatch = bfrangeRe.exec(s)) !== null) {
      var body = secMatch[1];
      var arrRe = /<([0-9a-fA-F\s]+)>\s*<([0-9a-fA-F\s]+)>\s*(?:\[([\s\S]*?)\]|<([0-9a-fA-F\s]+)>)/g;
      var rm;
      while ((rm = arrRe.exec(body)) !== null) {
        var startHex = rm[1].replace(/\s+/g, '').toLowerCase();
        var endHex = rm[2].replace(/\s+/g, '').toLowerCase();
        if (!startHex || !endHex) continue;
        var width = Math.max(startHex.length, endHex.length);
        if (width % 2 === 1) width += 1;
        var startNum = parseInt(startHex, 16);
        var endNum = parseInt(endHex, 16);
        if (isNaN(startNum) || isNaN(endNum) || endNum < startNum) continue;
        var cappedEnd = Math.min(endNum, startNum + 1024);

        if (rm[3] !== undefined) {
          var arrVals = [];
          var vRe = /<([0-9a-fA-F\s]+)>/g;
          var vm;
          while ((vm = vRe.exec(rm[3])) !== null) {
            arrVals.push(hexCodeUnitsToString(vm[1]));
          }
          for (var c = startNum; c <= cappedEnd; c += 1) {
            var vIdx = c - startNum;
            if (vIdx >= arrVals.length) break;
            if (arrVals[vIdx]) {
              var kHex = c.toString(16);
              while (kHex.length < width) kHex = '0' + kHex;
              map[kHex] = arrVals[vIdx];
            }
          }
        } else if (rm[4]) {
          var dstClean = rm[4].replace(/\s+/g, '').toLowerCase();
          var dstBase = parseInt(dstClean, 16);
          if (!isNaN(dstBase)) {
            for (var n = startNum; n <= cappedEnd; n += 1) {
              var srcK = n.toString(16);
              while (srcK.length < width) srcK = '0' + srcK;
              var dstCode = dstBase + (n - startNum);
              if (dstCode > 0 && dstCode <= 0xffff) {
                map[srcK] = String.fromCharCode(dstCode);
              }
            }
          }
        }
      }
    }
    return map;
  }

  function decodePdfHexString(hexRaw, cmap) {
    var clean = String(hexRaw || '').replace(/\s+/g, '').toLowerCase();
    if (!clean || /[^0-9a-f]/.test(clean)) return '';
    if (clean.length % 2 === 1) clean += '0';

    if (clean.indexOf('feff') === 0 && clean.length >= 8) {
      var u16 = hexCodeUnitsToString(clean.slice(4));
      if (u16) return u16;
    }

    var mapObj = (cmap && typeof cmap === 'object') ? cmap : null;
    var mapKeys = mapObj ? Object.keys(mapObj) : [];
    if (mapKeys.length) {
      var has4 = clean.length % 4 === 0 && mapKeys.some(function (k) { return k.length === 4; });
      if (has4) {
        var out4 = '';
        var hits4 = 0;
        for (var i = 0; i + 3 < clean.length; i += 4) {
          var k4 = clean.slice(i, i + 4);
          if (mapObj[k4] !== undefined) {
            out4 += mapObj[k4];
            hits4 += 1;
          } else {
            var c16 = parseInt(k4, 16);
            if (c16 >= 32 && c16 <= 126) out4 += String.fromCharCode(c16);
          }
        }
        if (hits4 > 0) return out4;
      }
      var has2 = mapKeys.some(function (k) { return k.length === 2; });
      if (has2) {
        var out2 = '';
        var hits2 = 0;
        for (var j = 0; j + 1 < clean.length; j += 2) {
          var k2 = clean.slice(j, j + 2);
          if (mapObj[k2] !== undefined) {
            out2 += mapObj[k2];
            hits2 += 1;
          } else {
            var b2 = parseInt(k2, 16);
            if (b2 >= 32 && b2 <= 126) out2 += String.fromCharCode(b2);
          }
        }
        if (hits2 > 0) return out2;
      }
    }

    var asciiOut = '';
    for (var m = 0; m + 1 < clean.length; m += 2) {
      var byteVal = parseInt(clean.slice(m, m + 2), 16);
      if (byteVal >= 32 && byteVal <= 126) asciiOut += String.fromCharCode(byteVal);
      else if (byteVal === 9 || byteVal === 10 || byteVal === 13) asciiOut += ' ';
    }
    return asciiOut;
  }

  function extractPdfLiteralsFromSegment(seg, cmap) {
    var parts = [];
    var i = 0;
    while (i < seg.length) {
      var ch = seg.charAt(i);
      if (ch === '(') {
        var depth = 1;
        var j = i + 1;
        var raw = '';
        while (j < seg.length && depth > 0) {
          var c = seg.charAt(j);
          if (c === '\\' && j + 1 < seg.length) {
            raw += c + seg.charAt(j + 1);
            j += 2;
            continue;
          }
          if (c === '(') depth += 1;
          else if (c === ')') depth -= 1;
          if (depth > 0) raw += c;
          j += 1;
        }
        var decoded = decodePdfLiteralString(raw);
        if (decoded) parts.push(decoded);
        i = j;
      } else if (ch === '<') {
        if (seg.charAt(i + 1) === '<') {
          i += 2;
          continue;
        }
        var endIdx = seg.indexOf('>', i + 1);
        if (endIdx !== -1) {
          var inner = seg.slice(i + 1, endIdx);
          if (/^[0-9a-fA-F\s]+$/.test(inner)) {
            var hexDecoded = decodePdfHexString(inner, cmap);
            if (hexDecoded) parts.push(hexDecoded);
            i = endIdx + 1;
            continue;
          }
        }
        i += 1;
      } else {
        i += 1;
      }
    }
    return parts.join(' ');
  }

  function extractTextFromPdfContentStream(streamStr, cmap) {
    var s = String(streamStr || '');
    if (!s) return '';
    var btRe = /\bBT\b([\s\S]*?)\bET\b/g;
    var chunks = [];
    var btMatch;
    while ((btMatch = btRe.exec(s)) !== null) {
      var extracted = extractPdfLiteralsFromSegment(btMatch[1], cmap);
      if (extracted) chunks.push(extracted);
    }
    var joined = chunks.join(' ').replace(/\s+/g, ' ').trim();
    return joined;
  }

  function isReadableExtractedText(txt) {
    var s = String(txt || '').replace(/\s+/g, ' ').trim();
    if (s.length < 15) return false;
    var printable = 0;
    for (var i = 0; i < s.length; i += 1) {
      var c = s.charCodeAt(i);
      if ((c >= 32 && c <= 126) || c === 181 || c === 176 || c === 177 || c === 8211 || c === 8212 || c === 8217 || c === 8220 || c === 8221) {
        printable += 1;
      }
    }
    if ((printable / s.length) < 0.72) return false;
    var words = s.match(/[a-zA-Z0-9]{2,}/g);
    return Boolean(words && words.length >= 3);
  }

  function extractPdfTextFromBytes(u8) {
    var bytes = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8 || []);
    if (bytes.length < 20) return Promise.resolve([]);
    var capBytes = bytes.length > 20 * 1024 * 1024 ? bytes.subarray(0, 20 * 1024 * 1024) : bytes;
    var latin = '';
    if (typeof TextDecoder !== 'undefined') {
      try {
        latin = new TextDecoder('latin1').decode(capBytes);
      } catch (_tdErr) {
        latin = '';
      }
    }
    if (!latin) {
      var chs = [];
      for (var b = 0; b < capBytes.length; b += 1) chs.push(String.fromCharCode(capBytes[b]));
      latin = chs.join('');
    }
    if (latin.indexOf('%PDF-') === -1) return Promise.resolve([]);

    var candidates = [];
    var searchPos = 0;
    while (candidates.length < 80) {
      var stIdx = latin.indexOf('stream', searchPos);
      if (stIdx === -1) break;
      searchPos = stIdx + 6;
      if (stIdx >= 3 && latin.slice(stIdx - 3, stIdx) === 'end') continue;
      if (stIdx > 0 && !/[\s>\]\/]/.test(latin.charAt(stIdx - 1))) continue;

      var dataStart = -1;
      if (latin.slice(stIdx, stIdx + 8) === 'stream\r\n') dataStart = stIdx + 8;
      else if (latin.slice(stIdx, stIdx + 7) === 'stream\n') dataStart = stIdx + 7;
      else if (latin.slice(stIdx, stIdx + 7) === 'stream\r') dataStart = stIdx + 7;
      if (dataStart === -1) continue;

      var endIdx = latin.indexOf('endstream', dataStart);
      if (endIdx === -1) break;
      searchPos = endIdx + 9;

      var dataEnd = endIdx;
      if (dataEnd > dataStart && capBytes[dataEnd - 1] === 10) dataEnd -= 1;
      if (dataEnd > dataStart && capBytes[dataEnd - 1] === 13) dataEnd -= 1;
      if (dataEnd <= dataStart || (dataEnd - dataStart) > 4 * 1024 * 1024) continue;

      var dictHeader = latin.slice(Math.max(0, stIdx - 360), stIdx);
      if (/\/(?:Image|DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode|Crypt|FontFile\d?)\b/.test(dictHeader)) {
        continue;
      }
      candidates.push({
        isFlate: /\/FlateDecode\b/.test(dictHeader),
        slice: capBytes.subarray(dataStart, dataEnd),
        rawLatin: latin.slice(dataStart, dataEnd)
      });
    }

    if (!candidates.length) return Promise.resolve([]);

    var decodedStreams = [];
    var mergedCmap = {};
    return candidates.reduce(function (chain, cand) {
      return chain.then(function () {
        var streamTextPromise = cand.isFlate
          ? inflateZlibBytes(cand.slice).then(function (outBytes) {
              if (typeof TextDecoder !== 'undefined') return new TextDecoder('latin1').decode(outBytes);
              var arr = [];
              for (var k = 0; k < outBytes.length; k += 1) arr.push(String.fromCharCode(outBytes[k]));
              return arr.join('');
            }).catch(function () { return ''; })
          : Promise.resolve(cand.rawLatin);

        return streamTextPromise.then(function (contentStr) {
          if (!contentStr) return;
          if (contentStr.indexOf('beginbfchar') !== -1 || contentStr.indexOf('beginbfrange') !== -1) {
            var cmapPart = parsePdfToUnicodeMap(contentStr);
            Object.keys(cmapPart).forEach(function (k) {
              mergedCmap[k] = cmapPart[k];
            });
          }
          if (contentStr.indexOf('BT') !== -1) {
            decodedStreams.push(contentStr);
          }
        });
      });
    }, Promise.resolve()).then(function () {
      var pages = [];
      var totalChars = 0;
      for (var i = 0; i < decodedStreams.length; i += 1) {
        if (pages.length >= 25 || totalChars >= 40000) break;
        var txt = extractTextFromPdfContentStream(decodedStreams[i], mergedCmap);
        if (isReadableExtractedText(txt)) {
          pages.push({ slide_or_page: pages.length + 1, text: txt });
          totalChars += txt.length;
        }
      }
      return pages;
    }).catch(function () {
      return [];
    });
  }

  function bytesToBase64(u8) {
    var bytes = toUint8Array(u8);
    if (!bytes.length) return '';
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
    }
    var chunks = [];
    for (var i = 0; i < bytes.length; i += 0x8000) {
      chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)));
    }
    if (typeof btoa === 'function') return btoa(chunks.join(''));
    return '';
  }

  function readZipEntryBytes(entry) {
    if (!entry || !entry.data || entry.data.length > 15 * 1024 * 1024) {
      return Promise.resolve(null);
    }
    return inflateRawBytes(entry.data, entry.compression).catch(function () {
      return null;
    });
  }

  function extractOfficeThumbnailFromBytes(u8, maxBytes) {
    var cap = Number(maxBytes) > 0 ? Number(maxBytes) : 400000;
    var entries = parseZipEntries(u8);
    var thumbEntry = null;
    for (var i = 0; i < entries.length; i += 1) {
      if (/^docProps\/thumbnail\.(jpe?g|png)$/i.test(entries[i].name)) {
        thumbEntry = entries[i];
        break;
      }
    }
    if (!thumbEntry) return Promise.resolve('');
    var isPng = /\.png$/i.test(thumbEntry.name);
    var mime = isPng ? 'image/png' : 'image/jpeg';
    return readZipEntryBytes(thumbEntry).then(function (outBytes) {
      if (!outBytes || !outBytes.length || outBytes.length > cap) return '';
      var b64 = bytesToBase64(outBytes);
      return b64 ? ('data:' + mime + ';base64,' + b64) : '';
    }).catch(function () {
      return '';
    });
  }

  function extractPptxMediaImagesFromBytes(u8, maxImages) {
    var limit = Number(maxImages) > 0 ? Number(maxImages) : 4;
    var entries = parseZipEntries(u8);
    var mediaEntries = entries.filter(function (ent) {
      return /^ppt\/media\/image\d*\.(png|jpe?g)$/i.test(ent.name);
    }).slice(0, limit);
    if (!mediaEntries.length) return Promise.resolve([]);
    var out = [];
    return mediaEntries.reduce(function (chain, ent) {
      return chain.then(function () {
        if (out.length >= limit) return;
        return readZipEntryBytes(ent).then(function (imgBytes) {
          if (!imgBytes || !imgBytes.length || imgBytes.length > 350000) return;
          var mime = /\.png$/i.test(ent.name) ? 'image/png' : 'image/jpeg';
          var b64 = bytesToBase64(imgBytes);
          if (b64) {
            out.push({
              name: ent.name.split('/').pop(),
              dataUrl: 'data:' + mime + ';base64,' + b64
            });
          }
        }).catch(function () { /* skip corrupt image */ });
      });
    }, Promise.resolve()).then(function () {
      return out;
    }).catch(function () {
      return [];
    });
  }

  function extractTextFromBrowserFile(fileObj, fileType) {
    var ft = String(fileType || '').trim().toLowerCase();
    if (!fileObj || (ft !== 'pptx' && ft !== 'docx' && ft !== 'pdf') || typeof fileObj.arrayBuffer !== 'function') {
      return Promise.resolve([]);
    }
    return fileObj.arrayBuffer().then(function (buf) {
      var u8 = new Uint8Array(buf);
      if (ft === 'pptx') return extractPptxTextFromBytes(u8);
      if (ft === 'docx') return extractDocxTextFromBytes(u8);
      return extractPdfTextFromBytes(u8);
    }).catch(function () {
      return [];
    });
  }

  return {
    encodeUtf8Bytes: encodeUtf8Bytes,
    toUint8Array: toUint8Array,
    crc32Bytes: crc32Bytes,
    sanitizeZipEntryName: sanitizeZipEntryName,
    buildZipArchive: buildZipArchive,
    parseZipEntries: parseZipEntries,
    inflateRawBytes: inflateRawBytes,
    inflateZlibBytes: inflateZlibBytes,
    decodeXmlEntities: decodeXmlEntities,
    extractXmlParagraphs: extractXmlParagraphs,
    extractDocxPagesFromXml: extractDocxPagesFromXml,
    parsePdfToUnicodeMap: parsePdfToUnicodeMap,
    decodePdfHexString: decodePdfHexString,
    extractOfficeThumbnailFromBytes: extractOfficeThumbnailFromBytes,
    extractPptxMediaImagesFromBytes: extractPptxMediaImagesFromBytes,
    extractPptxTextFromBytes: extractPptxTextFromBytes,
    extractDocxTextFromBytes: extractDocxTextFromBytes,
    extractPdfTextFromBytes: extractPdfTextFromBytes,
    extractTextFromBrowserFile: extractTextFromBrowserFile
  };
}));
