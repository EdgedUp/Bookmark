/**
 * Shared comment-, CDATA-, quote-, and namespace-safe XML scanner for IPC-2581.
 * Pure string scanning with zero DOMParser / innerHTML dependencies so every
 * core parser works identically on main thread, Web Workers, and Node/Vitest.
 */

export interface XmlAttr {
  /** Raw attribute name as written in source (e.g. `ipc:name`). */
  name: string;
  /** Local attribute name with any namespace prefix stripped. */
  localName: string;
  /** Decoded attribute value. */
  value: string;
  /** Raw attribute value offset (start) in the document or scanned slice. */
  nameStart: number;
  valueStart: number;
  valueEnd: number;
  quote: '"' | "'";
}

export interface XmlTagToken {
  isClose: boolean;
  selfClosing: boolean;
  /** Raw tag name including optional namespace prefix. */
  name: string;
  /** Local tag name with namespace prefix stripped. */
  localName: string;
  /** Start offset of `<` in the document. */
  start: number;
  /** Exclusive end offset just after `>`. */
  end: number;
  /** Full tag source slice `<...>`. */
  tagText: string;
  /** Inner attribute slice after tag name and before `>` or `/>`. */
  rawAttrs: string;
  /** Offset of `rawAttrs` within the document. */
  rawAttrsStart: number;
}

const NAMED_ENTITIES: Record<string, string> = {
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  amp: '&',
};

/** Decodes XML named entities and decimal/hex numeric character references. */
export function decodeXmlEntities(value: string): string {
  if (!value.includes('&')) return value;
  return value.replace(/&(#x[0-9a-fA-F]+|#X[0-9a-fA-F]+|#[0-9]+|quot|apos|lt|gt|amp);/g, (full, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    if (body.startsWith('#')) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    return NAMED_ENTITIES[body] ?? full;
  });
}

/** Escapes an attribute value for safe insertion inside the given quote character. */
export function escapeXmlAttribute(value: string, quote: '"' | "'" | string = '"'): string {
  const escaped = value.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return quote === "'"
    ? escaped.replace(/'/g, '&apos;')
    : escaped.replace(/"/g, '&quot;');
}

/** Strips an optional XML namespace prefix (`ipc:Layer` -> `Layer`). */
export function stripXmlPrefix(name: string): string {
  const colon = name.indexOf(':');
  return colon >= 0 ? name.slice(colon + 1) : name;
}

/**
 * Computes sorted, non-overlapping `[start, end)` ranges for XML comments,
 * CDATA sections, and processing instructions.
 */
export function computeIgnoredRanges(xml: string): Array<[number, number]> {
  // No `includes()` marker pre-check: each one is a full-document scan,
  // and the loop below already returns [] when no marker exists. On the
  // 21 MB sample the three pre-scans cost ~22 ms of this function's
  // ~30 ms, and it runs twice per board prepare (compatibility +
  // sanitizer). The loop itself is unchanged, so ranges are identical.
  const ranges: Array<[number, number]> = [];
  const len = xml.length;
  let i = 0;
  while (i < len) {
    const next = xml.indexOf('<', i);
    if (next < 0) break;
    const c1 = xml.charCodeAt(next + 1);
    if (c1 === 33) {
      // '!'
      if (xml.startsWith('<!--', next)) {
        const end = xml.indexOf('-->', next + 4);
        const stop = end < 0 ? len : end + 3;
        ranges.push([next, stop]);
        i = stop;
        continue;
      }
      if (xml.startsWith('<![CDATA[', next)) {
        const end = xml.indexOf(']]>', next + 9);
        const stop = end < 0 ? len : end + 3;
        ranges.push([next, stop]);
        i = stop;
        continue;
      }
    } else if (c1 === 63) {
      // '?' processing instruction
      const end = xml.indexOf('?>', next + 2);
      const stop = end < 0 ? len : end + 2;
      ranges.push([next, stop]);
      i = stop;
      continue;
    }
    i = next + 1;
  }
  return ranges;
}

/** Binary search checking whether `offset` falls inside any ignored range. */
export function isOffsetIgnored(offset: number, ranges: readonly [number, number][]): boolean {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [s, e] = ranges[mid];
    if (offset < s) hi = mid - 1;
    else if (offset >= e) lo = mid + 1;
    else return true;
  }
  return false;
}

/**
 * Finds the index of the closing `>` of a tag starting at `start`, safely
 * ignoring `>` characters that appear inside quoted attribute values.
 * Returns `-1` if the tag is truncated/unclosed.
 */
export function findTagEnd(xml: string, start: number): number {
  let quote = 0;
  for (let i = start + 1, len = xml.length; i < len; i++) {
    const ch = xml.charCodeAt(i);
    if (quote !== 0) {
      if (ch === quote) quote = 0;
    } else if (ch === 34 || ch === 39) {
      // '"' or "'"
      quote = ch;
    } else if (ch === 62) {
      // '>'
      return i;
    }
  }
  return -1;
}

const ATTR_RE = /([A-Za-z_:][\w:.-]*)\s*=\s*(["'])([\s\S]*?)\2/g;

/** Parses XML attributes with exact source offsets and decoded values. */
export function scanXmlAttrs(raw: string, baseOffset = 0): XmlAttr[] {
  const attrs: XmlAttr[] = [];
  ATTR_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ATTR_RE.exec(raw)) !== null) {
    const name = match[1];
    const quote = match[2] as '"' | "'";
    const rawValue = match[3];
    const quoteIdx = match[0].indexOf(quote);
    const valueStart = baseOffset + match.index + quoteIdx + 1;
    attrs.push({
      name,
      localName: stripXmlPrefix(name),
      value: decodeXmlEntities(rawValue),
      nameStart: baseOffset + match.index,
      valueStart,
      valueEnd: valueStart + rawValue.length,
      quote,
    });
  }
  return attrs;
}

function isXmlNameStart(c: number): boolean {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 58;
}

function isXmlNameChar(c: number): boolean {
  return isXmlNameStart(c) || (c >= 48 && c <= 57) || c === 46 || c === 45;
}

function isAsciiWs(c: number): boolean {
  return c === 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 11;
}

function forEachXmlAttrFast(
  raw: string,
  emit: (name: string, value: string) => void,
): void {
  const len = raw.length;
  let i = 0;
  while (i < len) {
    let c = raw.charCodeAt(i);
    if (!isXmlNameStart(c)) {
      i++;
      continue;
    }
    const nameStart = i;
    i++;
    while (i < len && isXmlNameChar(raw.charCodeAt(i))) i++;
    const nameEnd = i;
    while (i < len) {
      c = raw.charCodeAt(i);
      if (isAsciiWs(c)) { i++; continue; }
      if (c >= 128) {
        // Non-ASCII whitespace edge case: match regex semantics exactly.
        ATTR_RE.lastIndex = nameStart;
        const m = ATTR_RE.exec(raw);
        if (!m) return;
        const v = m[3];
        emit(m[1], v.indexOf('&') >= 0 ? decodeXmlEntities(v) : v);
        i = ATTR_RE.lastIndex;
        c = -1;
        break;
      }
      break;
    }
    if (c === -1) continue;
    if (i >= len || c !== 61 /* '=' */) {
      if (i < len && !isXmlNameStart(c)) i++;
      continue;
    }
    i++;
    while (i < len) {
      c = raw.charCodeAt(i);
      if (isAsciiWs(c)) { i++; continue; }
      if (c >= 128) {
        ATTR_RE.lastIndex = nameStart;
        const m = ATTR_RE.exec(raw);
        if (!m) return;
        const v = m[3];
        emit(m[1], v.indexOf('&') >= 0 ? decodeXmlEntities(v) : v);
        i = ATTR_RE.lastIndex;
        c = -1;
        break;
      }
      break;
    }
    if (c === -1) continue;
    if (i >= len || (c !== 34 /* '"' */ && c !== 39 /* "'" */)) {
      if (i < len && !isXmlNameStart(c)) i++;
      continue;
    }
    const valStart = i + 1;
    const quoteChar = c === 34 ? '"' : "'";
    const valEnd = raw.indexOf(quoteChar, valStart);
    if (valEnd < 0) {
      i = valStart;
      continue;
    }
    const ampIdx = raw.indexOf('&', valStart);
    const rawVal = raw.slice(valStart, valEnd);
    const value = ampIdx >= 0 && ampIdx < valEnd ? decodeXmlEntities(rawVal) : rawVal;
    emit(raw.slice(nameStart, nameEnd), value);
    i = valEnd + 1;
  }
}

/** Parses XML attributes into a plain object keyed by raw attribute name. */
export function parseXmlAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  if (raw.length === 0) return attrs;
  forEachXmlAttrFast(raw, (name, value) => {
    attrs[name] = value;
  });
  return attrs;
}

/** Parses XML attributes into a `Map<string, string>` keyed by raw attribute name. */
export function parseXmlAttrsMap(raw: string): Map<string, string> {
  const attrs = new Map<string, string>();
  if (raw.length === 0) return attrs;
  forEachXmlAttrFast(raw, (name, value) => {
    attrs.set(name, value);
  });
  return attrs;
}

/** Parses XML attributes into a plain object keyed by lowercased attribute name. */
export function parseXmlAttrsLower(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  if (raw.length === 0) return attrs;
  forEachXmlAttrFast(raw, (name, value) => {
    attrs[name.toLowerCase()] = value;
  });
  return attrs;
}

/**
 * Single-pass XML tag tokenizer skipping comments, CDATA, and processing
 * instructions, handling `>` inside quoted attribute values, and exposing
 * namespace-stripped `localName`.
 */
export function forEachXmlTag(
  xml: string,
  handler: (token: XmlTagToken) => boolean | void,
): void {
  const len = xml.length;
  let i = 0;
  while (i < len) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) break;
    const next = xml.charCodeAt(lt + 1);
    if (next === 33) {
      // Comment, CDATA, or DOCTYPE
      if (xml.startsWith('<!--', lt)) {
        const end = xml.indexOf('-->', lt + 4);
        i = end < 0 ? len : end + 3;
        continue;
      }
      if (xml.startsWith('<![CDATA[', lt)) {
        const end = xml.indexOf(']]>', lt + 9);
        i = end < 0 ? len : end + 3;
        continue;
      }
      const end = findTagEnd(xml, lt);
      i = end < 0 ? len : end + 1;
      continue;
    }
    if (next === 63) {
      // Processing instruction
      const end = xml.indexOf('?>', lt + 2);
      i = end < 0 ? len : end + 2;
      continue;
    }

    const gt = findTagEnd(xml, lt);
    if (gt < 0) break;
    const isClose = next === 47; // '/'
    const nameStart = isClose ? lt + 2 : lt + 1;
    let nameEnd = nameStart;
    while (nameEnd < gt) {
      const ch = xml.charCodeAt(nameEnd);
      if (ch <= 32 || ch === 47 || ch === 62) break;
      nameEnd++;
    }
    if (nameEnd === nameStart || !isXmlNameStart(xml.charCodeAt(nameStart))) {
      i = gt + 1;
      continue;
    }
    const name = xml.slice(nameStart, nameEnd);

    let innerEnd = gt;
    let selfClosing = false;
    if (!isClose) {
      let back = gt - 1;
      while (back >= nameEnd && xml.charCodeAt(back) <= 32) back--;
      if (back >= nameEnd && xml.charCodeAt(back) === 47) {
        selfClosing = true;
        innerEnd = back;
      }
    }
    const rawAttrs = nameEnd < innerEnd ? xml.slice(nameEnd, innerEnd) : '';
    const keepGoing = handler({
      isClose,
      selfClosing,
      name,
      localName: stripXmlPrefix(name),
      start: lt,
      end: gt + 1,
      tagText: xml.slice(lt, gt + 1),
      rawAttrs,
      rawAttrsStart: nameEnd,
    });
    if (keepGoing === false) return;
    i = gt + 1;
  }
}

/**
 * Allocation-free variant of {@link forEachXmlTag} for parsers that do not
 * need source offsets or `tagText` slices. Emits identical tag order and
 * skips comments, CDATA, DOCTYPE, and PIs with the exact same rules.
 */
export function forEachXmlTokenSlim(
  input: string | XmlTokenStream,
  handler: (isClose: boolean, localName: string, selfClosing: boolean, rawAttrs: string) => boolean | void,
): void {
  if (typeof input !== 'string') {
    for (const token of input.tokens) {
      if (handler(token.isClose, token.localName, token.selfClosing, token.rawAttrs) === false) return;
    }
    return;
  }
  const xml = input;
  const len = xml.length;
  let i = 0;
  while (i < len) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) break;
    const next = xml.charCodeAt(lt + 1);
    if (next === 33) {
      if (xml.startsWith('<!--', lt)) {
        const end = xml.indexOf('-->', lt + 4);
        i = end < 0 ? len : end + 3;
        continue;
      }
      if (xml.startsWith('<![CDATA[', lt)) {
        const end = xml.indexOf(']]>', lt + 9);
        i = end < 0 ? len : end + 3;
        continue;
      }
      const end = findTagEnd(xml, lt);
      i = end < 0 ? len : end + 1;
      continue;
    }
    if (next === 63) {
      const end = xml.indexOf('?>', lt + 2);
      i = end < 0 ? len : end + 2;
      continue;
    }

    const gt = findTagEnd(xml, lt);
    if (gt < 0) break;
    const isClose = next === 47; // '/'
    const nameStart = isClose ? lt + 2 : lt + 1;
    let nameEnd = nameStart;
    while (nameEnd < gt) {
      const ch = xml.charCodeAt(nameEnd);
      if (ch <= 32 || ch === 47 || ch === 62) break;
      nameEnd++;
    }
    if (nameEnd === nameStart || !isXmlNameStart(xml.charCodeAt(nameStart))) {
      i = gt + 1;
      continue;
    }
    let localStart = nameStart;
    for (let k = nameStart; k < nameEnd; k++) {
      if (xml.charCodeAt(k) === 58 /* ':' */) {
        localStart = k + 1;
        break;
      }
    }
    const localName = xml.slice(localStart, nameEnd);

    let innerEnd = gt;
    let selfClosing = false;
    if (!isClose) {
      let back = gt - 1;
      while (back >= nameEnd && xml.charCodeAt(back) <= 32) back--;
      if (back >= nameEnd && xml.charCodeAt(back) === 47) {
        selfClosing = true;
        innerEnd = back;
      }
    }
    const rawAttrs = nameEnd < innerEnd ? xml.slice(nameEnd, innerEnd) : '';
    if (handler(isClose, localName, selfClosing, rawAttrs) === false) return;
    i = gt + 1;
  }
}

/**
 * Extracts balanced element blocks matching `tagName` (case-insensitive,
 * namespace-safe) while ignoring comments, CDATA, and PIs.
 */
export function extractTagBlocks(xml: string, tagName: string): string[] {
  const target = tagName.toLowerCase();
  const blocks: string[] = [];
  let depth = 0;
  let blockStart = -1;

  forEachXmlTag(xml, (token) => {
    if (token.localName.toLowerCase() !== target) return;
    if (!token.isClose) {
      if (token.selfClosing) {
        if (depth === 0) blocks.push(token.tagText);
      } else {
        if (depth === 0) blockStart = token.start;
        depth++;
      }
    } else if (depth > 0) {
      depth--;
      if (depth === 0 && blockStart >= 0) {
        blocks.push(xml.slice(blockStart, token.end));
        blockStart = -1;
      }
    }
  });
  return blocks;
}

/**
 * Shared, single-pass XML token stream (step 7a).
 *
 * Tokenize a document once with {@link createXmlTokenStream} and hand the
 * same stream to every parser that accepts one, instead of each parser
 * re-scanning the full XML string with {@link forEachXmlTag} /
 * {@link extractTagBlocks}. Tokens are exactly the tokens
 * {@link forEachXmlTag} would emit for `stream.xml`, in document order,
 * with the same comment/CDATA/PI skipping and quote/namespace handling;
 * token offsets index into `stream.xml`, so a stream is bound to the
 * document it was created from and must never be reused for another one.
 *
 * The stream retains the source string plus one token object per tag, so
 * drop it once the parse pipeline that shares it has finished.
 * Migrated so far: `ipcStackupParser`, `ipcGeometryParser` (step 7b),
 * conformance vendor-profile detection when supplied a stream (step 7c;
 * its string input keeps the legacy regex fast path and never tokenizes),
 * and the conformance main scan (step 7d; raw-bound stream supplied by
 * the caller, or built inside conformance under a measured size cap —
 * large string-only documents keep the legacy TAG_RE scan), and the
 * connectivity XML net scan (step 7e; same measured hybrid).
 * Other parsers still scan the raw string and migrate one at a time
 * behind equivalence tests.
 */
export interface XmlTokenStream {
  /** Source document the tokens were scanned from. */
  readonly xml: string;
  /** Every tag token in document order (comments/CDATA/PIs skipped). */
  readonly tokens: readonly XmlTagToken[];
}

/** Tokenizes `xml` once into a shareable {@link XmlTokenStream}. */
export function createXmlTokenStream(xml: string): XmlTokenStream {
  const tokens: XmlTagToken[] = [];
  forEachXmlTag(xml, (token) => {
    tokens.push(token);
  });
  return { xml, tokens };
}

/** Type guard distinguishing a pre-tokenized stream from a raw XML string. */
export function isXmlTokenStream(value: string | XmlTokenStream): value is XmlTokenStream {
  return typeof value !== 'string';
}

/**
 * {@link extractTagBlocks} over an already-tokenized stream: returns the
 * identical block strings `extractTagBlocks(stream.xml, tagName)` would,
 * without re-scanning the document. Balanced nesting, self-closing,
 * stray-close, and unclosed-element handling match `extractTagBlocks`
 * exactly because both walk the same token sequence with the same
 * depth algorithm.
 */
export function tokenStreamTagBlocks(stream: XmlTokenStream, tagName: string): string[] {
  const target = tagName.toLowerCase();
  // Length pre-filter avoids a toLowerCase allocation per token; it is
  // only sound for ASCII targets (non-ASCII lowercasing can change length).
  const asciiTarget = /^[\x00-\x7f]*$/.test(target);
  const blocks: string[] = [];
  let depth = 0;
  let blockStart = -1;

  for (const token of stream.tokens) {
    if (asciiTarget && token.localName.length !== target.length) continue;
    if (token.localName.toLowerCase() !== target) continue;
    if (!token.isClose) {
      if (token.selfClosing) {
        if (depth === 0) blocks.push(token.tagText);
      } else {
        if (depth === 0) blockStart = token.start;
        depth++;
      }
    } else if (depth > 0) {
      depth--;
      if (depth === 0 && blockStart >= 0) {
        blocks.push(stream.xml.slice(blockStart, token.end));
        blockStart = -1;
      }
    }
  }
  return blocks;
}

/**
 * Iterates the tokens of a raw XML string (scanning it, exactly as
 * {@link forEachXmlTag}) or of a shared {@link XmlTokenStream} (walking
 * the pre-tokenized array, no re-scan). Token sequence and the
 * return-`false`-to-stop contract are identical either way, so a parser
 * migrated to `string | XmlTokenStream` keeps its string path byte-for-
 * byte and only skips scans when the caller supplies a stream.
 */
export function forEachXmlToken(
  input: string | XmlTokenStream,
  handler: (token: XmlTagToken) => boolean | void,
): void {
  if (typeof input === 'string') {
    forEachXmlTag(input, handler);
    return;
  }
  for (const token of input.tokens) {
    if (handler(token) === false) return;
  }
}

/** Finds the first opening tag whose local name matches `tagName` (case-insensitive). */
export function findFirstTag(input: string | XmlTokenStream, tagName: string): XmlTagToken | null {
  const target = tagName.toLowerCase();
  let found: XmlTagToken | null = null;
  forEachXmlToken(input, (token) => {
    if (!token.isClose && token.localName.toLowerCase() === target) {
      found = token;
      return false;
    }
    return true;
  });
  return found;
}
