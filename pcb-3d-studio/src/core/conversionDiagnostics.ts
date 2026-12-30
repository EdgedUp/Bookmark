import type { ConvertWarning } from '@boardui/converter';
import { escapeCsvCell } from '../utils/activeBomHandoff';

export type DiagnosticSource = 'reader' | 'converter' | 'exception';
export type DiagnosticResolution =
  | 'parser-line'
  | 'matched-symbol'
  | 'exception-line'
  | 'unresolved';
export type AdditionalOccurrenceLimit = number | 'all';

export interface XmlSnippetLine {
  line: number;
  text: string;
  isTarget: boolean;
  truncated: boolean;
}

export interface XmlSnippet {
  line: number;
  /** UTF-8 byte offset of the target, when known or derivable. */
  offset: number | null;
  /** JavaScript string offset of the target, when known or derivable. */
  charOffset: number | null;
  sourceLine: string;
  lines: XmlSnippetLine[];
  lineTruncated: boolean;
}

export interface AdditionalOccurrence {
  line: number;
  offset: number;
  charOffset: number;
  sourceLine: string;
  snippet: XmlSnippet;
}

export interface DiagnosticWarning {
  id: string;
  index: number;
  source: Exclude<DiagnosticSource, 'exception'>;
  message: string;
  occurrences: number;
  line: number | null;
  offset: number | null;
  resolution: DiagnosticResolution;
  matchedSymbol: string | null;
  matchedTag: string | null;
  snippet: XmlSnippet | null;
  additionalOccurrences: AdditionalOccurrence[];
  additionalScanLimit: AdditionalOccurrenceLimit | null;
}

export interface ConversionExceptionRecord {
  name: string;
  message: string;
  stack: string | null;
  stage: string | null;
  line: number | null;
  offset: number | null;
  resolution: DiagnosticResolution;
  snippet: XmlSnippet | null;
  occurredAt: string;
}

export interface HeaderLineRecord {
  line: number;
  offset: number;
  text: string;
}

export interface SpecSnapshot {
  name: string | null;
  line: number;
  lines: HeaderLineRecord[];
  truncated: boolean;
}

export interface StackupSnapshot {
  startLine: number;
  endLine: number;
  lines: HeaderLineRecord[];
  truncated: boolean;
}

export interface GlbLayerZRange {
  id: string;
  name: string | null;
  kind: 'layer' | 'drill' | 'unknown';
  zMin: number | null;
  zMax: number | null;
  zMinMm: number | null;
  zMaxMm: number | null;
  thicknessMm: number | null;
}

export interface BoardHeaderSnapshot {
  cadHeader: HeaderLineRecord | null;
  layers: HeaderLineRecord[];
  specs: SpecSnapshot[];
  stackup: StackupSnapshot | null;
  glbLayers: GlbLayerZRange[];
}

export interface ConversionDiagnosticBundle {
  version: 1;
  generatedAt: string;
  fileName: string | null;
  boardName: string | null;
  rawXmlChars: number;
  rawXmlBytes: number;
  rawXmlLines: number;
  uniqueWarningCount: number;
  totalOccurrences: number;
  exceptionCount: number;
  warnings: DiagnosticWarning[];
  exception: ConversionExceptionRecord | null;
  headerSnapshot: BoardHeaderSnapshot;
  redacted: boolean;
}

export interface BuildDiagnosticBundleOptions {
  rawXmlText: string | null;
  warnings?: readonly ConvertWarning[];
  exception?: ConversionExceptionRecord | null;
  fileName?: string | null;
  boardName?: string | null;
  glbBytes?: ArrayBuffer | Uint8Array | null;
  glbLayers?: readonly GlbLayerZRange[];
  generatedAt?: string;
}

export interface LineIndex {
  readonly starts: Uint32Array;
  readonly byteStarts: Uint32Array;
  readonly lineCount: number;
  readonly byteLength: number;
  lineStart(line: number): number;
  lineEnd(line: number): number;
  lineText(line: number): string;
  lineAtCharOffset(offset: number): number;
  lineAtByteOffset(offset: number): number;
  byteOffsetAtCharOffset(offset: number): number;
  charOffsetAtByteOffset(offset: number): number;
}

const MAX_SNIPPET_LINE_CHARS = 400;
const LONG_LINE_WINDOW_CHARS = 200;
const MAX_SNAPSHOT_BLOCK_LINES = 240;

function utf8ByteLength(codePoint: number): number {
  if (codePoint <= 0x7f) return 1;
  if (codePoint <= 0x7ff) return 2;
  if (codePoint <= 0xffff) return 3;
  return 4;
}

function binarySearchFloor(values: Uint32Array, target: number): number {
  let lo = 0;
  let hi = values.length - 1;
  let answer = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (values[mid] <= target) {
      answer = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return answer;
}

/**
 * Build char- and byte-offset line indexes in one pass. The arrays contain one
 * Uint32 per line, avoiding an array of millions of line strings for large XML.
 */
export function createLineIndex(rawXmlText: string): LineIndex {
  const starts: number[] = [0];
  const byteStarts: number[] = [0];
  let byteOffset = 0;

  for (let i = 0; i < rawXmlText.length; ) {
    const codePoint = rawXmlText.codePointAt(i) ?? 0;
    const width = codePoint > 0xffff ? 2 : 1;
    const bytes = utf8ByteLength(codePoint);
    byteOffset += bytes;

    if (codePoint === 0x0d || codePoint === 0x0a) {
      let next = i + width;
      if (codePoint === 0x0d && rawXmlText.charCodeAt(next) === 0x0a) {
        next += 1;
        byteOffset += 1;
      }
      if (next < rawXmlText.length) {
        starts.push(next);
        byteStarts.push(byteOffset);
      } else if (rawXmlText.length > 0) {
        // A trailing newline starts a final empty line in editor numbering.
        starts.push(next);
        byteStarts.push(byteOffset);
      }
      i = next;
      continue;
    }
    i += width;
  }

  const startsArray = Uint32Array.from(starts);
  const byteStartsArray = Uint32Array.from(byteStarts);
  const lineCount = startsArray.length;

  const clampLine = (line: number): number =>
    Math.max(1, Math.min(lineCount, Math.trunc(line) || 1));

  const lineStart = (line: number): number => startsArray[clampLine(line) - 1];

  const lineEnd = (line: number): number => {
    const clamped = clampLine(line);
    let end = clamped < lineCount ? startsArray[clamped] : rawXmlText.length;
    while (end > startsArray[clamped - 1] && (rawXmlText[end - 1] === '\n' || rawXmlText[end - 1] === '\r')) {
      end -= 1;
    }
    return end;
  };

  const lineAtCharOffset = (offset: number): number => {
    const clamped = Math.max(0, Math.min(rawXmlText.length, Math.trunc(offset) || 0));
    return binarySearchFloor(startsArray, clamped) + 1;
  };

  const lineAtByteOffset = (offset: number): number => {
    const clamped = Math.max(0, Math.min(byteOffset, Math.trunc(offset) || 0));
    return binarySearchFloor(byteStartsArray, clamped) + 1;
  };

  const byteOffsetAtCharOffset = (offset: number): number => {
    const clamped = Math.max(0, Math.min(rawXmlText.length, Math.trunc(offset) || 0));
    const line = lineAtCharOffset(clamped);
    let bytes = byteStartsArray[line - 1];
    for (let i = startsArray[line - 1]; i < clamped; ) {
      const codePoint = rawXmlText.codePointAt(i) ?? 0;
      bytes += utf8ByteLength(codePoint);
      i += codePoint > 0xffff ? 2 : 1;
    }
    return bytes;
  };

  const charOffsetAtByteOffset = (offset: number): number => {
    const clamped = Math.max(0, Math.min(byteOffset, Math.trunc(offset) || 0));
    const line = lineAtByteOffset(clamped);
    let bytes = byteStartsArray[line - 1];
    let i = startsArray[line - 1];
    const end = lineEnd(line);
    while (i < end && bytes < clamped) {
      const codePoint = rawXmlText.codePointAt(i) ?? 0;
      const width = codePoint > 0xffff ? 2 : 1;
      const nextBytes = bytes + utf8ByteLength(codePoint);
      if (nextBytes > clamped) break;
      bytes = nextBytes;
      i += width;
    }
    return i;
  };

  return {
    starts: startsArray,
    byteStarts: byteStartsArray,
    lineCount,
    byteLength: byteOffset,
    lineStart,
    lineEnd,
    lineText: (line) => rawXmlText.slice(lineStart(line), lineEnd(line)),
    lineAtCharOffset,
    lineAtByteOffset,
    byteOffsetAtCharOffset,
    charOffsetAtByteOffset,
  };
}

function windowLineText(
  text: string,
  focusColumn: number | null,
): { text: string; truncated: boolean } {
  if (text.length <= MAX_SNIPPET_LINE_CHARS) return { text, truncated: false };
  const focus = focusColumn === null ? 0 : Math.max(0, Math.min(text.length, focusColumn));
  const start = Math.max(0, Math.min(text.length - MAX_SNIPPET_LINE_CHARS, focus - LONG_LINE_WINDOW_CHARS));
  const end = Math.min(text.length, start + MAX_SNIPPET_LINE_CHARS);
  return {
    text: `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`,
    truncated: true,
  };
}

export interface ExtractSnippetOptions {
  line?: number | null;
  /** UTF-8 byte offset, as reported by the Rust reader. */
  offset?: number | null;
  /** JavaScript string offset, used for symbol and scanner matches. */
  charOffset?: number | null;
  contextLines?: number;
}

export function extractXmlSnippet(
  rawXmlText: string,
  index: LineIndex,
  options: ExtractSnippetOptions,
): XmlSnippet | null {
  if (!rawXmlText) return null;
  let line: number | null = null;
  let charOffset: number | null = null;
  let byteOffset: number | null = null;

  if (options.charOffset !== undefined && options.charOffset !== null) {
    charOffset = Math.max(0, Math.min(rawXmlText.length, Math.trunc(options.charOffset)));
    line = index.lineAtCharOffset(charOffset);
    byteOffset = index.byteOffsetAtCharOffset(charOffset);
  } else if (options.offset !== undefined && options.offset !== null) {
    byteOffset = Math.max(0, Math.min(index.byteLength, Math.trunc(options.offset)));
    charOffset = index.charOffsetAtByteOffset(byteOffset);
    line = index.lineAtByteOffset(byteOffset);
  } else if (options.line !== undefined && options.line !== null) {
    line = Math.max(1, Math.min(index.lineCount, Math.trunc(options.line)));
    charOffset = index.lineStart(line);
    byteOffset = index.byteStarts[line - 1];
  }
  if (line === null) return null;

  const context = Math.max(0, Math.trunc(options.contextLines ?? 2));
  const first = Math.max(1, line - context);
  const last = Math.min(index.lineCount, line + context);
  const lines: XmlSnippetLine[] = [];
  let sourceLine = '';
  let lineTruncated = false;

  for (let current = first; current <= last; current += 1) {
    const rawLine = index.lineText(current);
    const focusColumn =
      current === line && charOffset !== null ? charOffset - index.lineStart(current) : null;
    const windowed = windowLineText(rawLine, focusColumn);
    if (current === line) {
      sourceLine = windowed.text;
      lineTruncated = windowed.truncated;
    }
    lines.push({
      line: current,
      text: windowed.text,
      isTarget: current === line,
      truncated: windowed.truncated,
    });
  }

  return {
    line,
    offset: byteOffset,
    charOffset,
    sourceLine,
    lines,
    lineTruncated,
  };
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

interface SymbolEntry {
  tag: string;
  attrs: Record<string, string>;
  charOffset: number;
}

const SYMBOL_TAGS = ['Layer', 'StackupLayer', 'StackupGroup', 'Stackup', 'Spec', 'Component'] as const;

function buildSymbolIndex(rawXmlText: string): Map<string, SymbolEntry> {
  const index = new Map<string, SymbolEntry>();
  const tagPattern = new RegExp(`<(${SYMBOL_TAGS.join('|')})\\b[^>]*>`, 'g');
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(rawXmlText)) !== null) {
    const tag = match[1];
    const attrs: Record<string, string> = {};
    const attrPattern = /([A-Za-z_:][\w:.-]*)\s*=\s*(["'])(.*?)\2/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrPattern.exec(match[0])) !== null) {
      attrs[attrMatch[1]] = decodeXmlEntities(attrMatch[3]);
    }
    const entry: SymbolEntry = { tag, attrs, charOffset: match.index };
    for (const attr of ['name', 'id', 'refDes', 'layerOrGroupRef']) {
      const value = attrs[attr];
      if (value) {
        const key = `${tag}\0${attr}\0${value}`;
        if (!index.has(key)) index.set(key, entry);
      }
    }
  }
  return index;
}

function backtickSymbols(message: string): string[] {
  const symbols: string[] = [];
  const pattern = /`([^`]+)`/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(message)) !== null) {
    const symbol = match[1].trim();
    if (symbol && !symbols.includes(symbol)) symbols.push(symbol);
  }
  return symbols;
}

function symbolTagOrder(message: string): string[] {
  const lower = message.toLowerCase();
  if (/stack-?up/.test(lower)) return ['Stackup', 'StackupGroup', 'StackupLayer', 'Layer', 'Spec', 'Component'];
  if (/\blayer\b|layerfunction/.test(lower)) return ['Layer', 'StackupLayer', 'StackupGroup', 'Stackup', 'Spec', 'Component'];
  if (/\bspec\b|material/.test(lower)) return ['Spec', 'Layer', 'StackupLayer', 'Stackup', 'Component'];
  if (/component|refdes|reference designator/.test(lower)) return ['Component', 'Layer', 'StackupLayer', 'Spec', 'Stackup'];
  return ['Layer', 'StackupLayer', 'StackupGroup', 'Stackup', 'Spec', 'Component'];
}

export interface ResolvedWarningSource {
  resolution: DiagnosticResolution;
  line: number | null;
  offset: number | null;
  charOffset: number | null;
  matchedSymbol: string | null;
  matchedTag: string | null;
  snippet: XmlSnippet | null;
}

export function resolveWarningSource(
  warning: ConvertWarning,
  rawXmlText: string,
  lineIndex: LineIndex,
  symbolIndex?: Map<string, SymbolEntry>,
): ResolvedWarningSource {
  if (warning.line !== undefined || warning.offset !== undefined) {
    const snippet = extractXmlSnippet(rawXmlText, lineIndex, {
      line: warning.line ?? null,
      offset: warning.offset ?? null,
      contextLines: 2,
    });
    return {
      resolution: 'parser-line',
      line: snippet?.line ?? warning.line ?? null,
      offset: snippet?.offset ?? warning.offset ?? null,
      charOffset: snippet?.charOffset ?? null,
      matchedSymbol: null,
      matchedTag: null,
      snippet,
    };
  }

  const symbols = backtickSymbols(warning.message);
  if (symbols.length > 0) {
    const index = symbolIndex ?? buildSymbolIndex(rawXmlText);
    const tags = symbolTagOrder(warning.message);
    // Try every symbol against the preferred tag family before falling back to
    // less likely families. This prevents an enum such as CONDUCTOR, or a
    // stackup layer reference, from shadowing the actual declaration.
    for (const tag of tags) {
      for (const symbol of symbols) {
        for (const attr of ['name', 'id', 'refDes', 'layerOrGroupRef']) {
          const entry = index.get(`${tag}\0${attr}\0${symbol}`);
          if (!entry) continue;
          const snippet = extractXmlSnippet(rawXmlText, lineIndex, {
            charOffset: entry.charOffset,
            contextLines: 2,
          });
          return {
            resolution: 'matched-symbol',
            line: snippet?.line ?? lineIndex.lineAtCharOffset(entry.charOffset),
            offset: snippet?.offset ?? lineIndex.byteOffsetAtCharOffset(entry.charOffset),
            charOffset: entry.charOffset,
            matchedSymbol: symbol,
            matchedTag: tag,
            snippet,
          };
        }
      }
    }
  }

  return {
    resolution: 'unresolved',
    line: null,
    offset: null,
    charOffset: null,
    matchedSymbol: null,
    matchedTag: null,
    snippet: null,
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function quotedSymbols(message: string): string[] {
  const symbols = backtickSymbols(message);
  const pattern = /'([^']+)'/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(message)) !== null) {
    const symbol = match[1].trim();
    if (symbol && !symbols.includes(symbol)) symbols.push(symbol);
  }
  return symbols;
}

function additionalOccurrencePattern(message: string): RegExp | null {
  const unknownAttribute = message.match(
    /unknown attribute\s+['`]([^'`]+)['`]\s+of\s+['`]([^'`]+)['`]/i,
  );
  if (unknownAttribute) {
    return new RegExp(
      `<${escapeRegExp(unknownAttribute[2])}\\b[^>]*\\b${escapeRegExp(unknownAttribute[1])}\\s*=`,
      'g',
    );
  }
  const unknownElement = message.match(/unknown element\s+['`]([^'`]+)['`]/i);
  if (unknownElement) {
    return new RegExp(`<${escapeRegExp(unknownElement[1])}\\b`, 'g');
  }
  const symbols = quotedSymbols(message);
  if (symbols.length === 0) return null;
  // Prefer an attribute-value match, then fall back to the exact token. The
  // alternation is deliberately anchored to quotes for the first branch.
  const symbol = escapeRegExp(symbols[0]);
  return new RegExp(`(?:["']${symbol}["']|\\b${symbol}\\b)`, 'g');
}

export function scanAdditionalOccurrences(
  warning: DiagnosticWarning,
  rawXmlText: string,
  lineIndex: LineIndex,
  limit: AdditionalOccurrenceLimit = 5,
): AdditionalOccurrence[] {
  if (warning.occurrences <= 1 || !rawXmlText) return [];
  const pattern = additionalOccurrencePattern(warning.message);
  if (!pattern) return [];
  const max =
    limit === 'all'
      ? Math.max(0, warning.occurrences - 1)
      : Math.max(0, Math.min(Math.trunc(limit), warning.occurrences - 1));
  if (max === 0) return [];

  const results: AdditionalOccurrence[] = [];
  const seenLines = new Set<number>(warning.line === null ? [] : [warning.line]);
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(rawXmlText)) !== null && results.length < max) {
    const charOffset = match.index;
    const line = lineIndex.lineAtCharOffset(charOffset);
    if (seenLines.has(line)) continue;
    seenLines.add(line);
    const snippet = extractXmlSnippet(rawXmlText, lineIndex, { charOffset, contextLines: 2 });
    if (!snippet) continue;
    results.push({
      line,
      offset: snippet.offset ?? lineIndex.byteOffsetAtCharOffset(charOffset),
      charOffset,
      sourceLine: snippet.sourceLine,
      snippet,
    });
    if (match[0].length === 0) pattern.lastIndex += 1;
  }
  return results;
}

function headerLine(_rawXmlText: string, index: LineIndex, charOffset: number): HeaderLineRecord {
  const line = index.lineAtCharOffset(charOffset);
  return {
    line,
    offset: index.byteOffsetAtCharOffset(charOffset),
    text: windowLineText(index.lineText(line), charOffset - index.lineStart(line)).text,
  };
}

function snapshotBlock(
  _rawXmlText: string,
  index: LineIndex,
  startOffset: number,
  endOffset: number,
): { lines: HeaderLineRecord[]; truncated: boolean; startLine: number; endLine: number } {
  const startLine = index.lineAtCharOffset(startOffset);
  const endLine = index.lineAtCharOffset(Math.max(startOffset, endOffset - 1));
  const total = endLine - startLine + 1;
  const lines: HeaderLineRecord[] = [];
  const pushLine = (line: number) => {
    lines.push({
      line,
      offset: index.byteStarts[line - 1],
      text: windowLineText(index.lineText(line), null).text,
    });
  };
  if (total <= MAX_SNAPSHOT_BLOCK_LINES) {
    for (let line = startLine; line <= endLine; line += 1) pushLine(line);
    return { lines, truncated: false, startLine, endLine };
  }
  const head = Math.floor(MAX_SNAPSHOT_BLOCK_LINES * 0.8);
  const tail = MAX_SNAPSHOT_BLOCK_LINES - head;
  for (let line = startLine; line < startLine + head; line += 1) pushLine(line);
  for (let line = endLine - tail + 1; line <= endLine; line += 1) pushLine(line);
  return { lines, truncated: true, startLine, endLine };
}

function findBlockEnd(rawXmlText: string, tag: string, startOffset: number): number {
  const openEnd = rawXmlText.indexOf('>', startOffset);
  if (openEnd < 0) return rawXmlText.length;
  if (rawXmlText[openEnd - 1] === '/') return openEnd + 1;
  const pattern = new RegExp(`</?${escapeRegExp(tag)}\\b[^>]*>`, 'g');
  pattern.lastIndex = startOffset;
  let depth = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(rawXmlText)) !== null) {
    if (match[0].startsWith('</')) {
      depth -= 1;
      if (depth === 0) return match.index + match[0].length;
    } else if (!match[0].endsWith('/>')) {
      depth += 1;
    }
  }
  return rawXmlText.length;
}

export function extractBoardHeaderSnapshot(
  rawXmlText: string,
  lineIndex: LineIndex,
  glbLayers: readonly GlbLayerZRange[] = [],
): BoardHeaderSnapshot {
  const snapshot: BoardHeaderSnapshot = {
    cadHeader: null,
    layers: [],
    specs: [],
    stackup: null,
    glbLayers: [...glbLayers],
  };
  if (!rawXmlText) return snapshot;

  const cadHeaderMatch = /<CadHeader\b[^>]*>/.exec(rawXmlText);
  if (cadHeaderMatch) snapshot.cadHeader = headerLine(rawXmlText, lineIndex, cadHeaderMatch.index);

  const layerPattern = /<Layer\b[^>]*>/g;
  let layerMatch: RegExpExecArray | null;
  while ((layerMatch = layerPattern.exec(rawXmlText)) !== null) {
    snapshot.layers.push(headerLine(rawXmlText, lineIndex, layerMatch.index));
  }

  const specPattern = /<Spec\b[^>]*>/g;
  let specMatch: RegExpExecArray | null;
  while ((specMatch = specPattern.exec(rawXmlText)) !== null) {
    const nameMatch = /\bname\s*=\s*(["'])(.*?)\1/.exec(specMatch[0]);
    const end = findBlockEnd(rawXmlText, 'Spec', specMatch.index);
    const block = snapshotBlock(rawXmlText, lineIndex, specMatch.index, end);
    snapshot.specs.push({
      name: nameMatch ? decodeXmlEntities(nameMatch[2]) : null,
      line: block.startLine,
      lines: block.lines,
      truncated: block.truncated,
    });
    specPattern.lastIndex = Math.max(specPattern.lastIndex, end);
  }

  const stackupMatch = /<Stackup\b[^>]*>/.exec(rawXmlText);
  if (stackupMatch) {
    const end = findBlockEnd(rawXmlText, 'Stackup', stackupMatch.index);
    const block = snapshotBlock(rawXmlText, lineIndex, stackupMatch.index, end);
    snapshot.stackup = {
      startLine: block.startLine,
      endLine: block.endLine,
      lines: block.lines,
      truncated: block.truncated,
    };
  }
  return snapshot;
}

function glbJson(glb: ArrayBuffer | Uint8Array): Record<string, unknown> | null {
  const bytes = glb instanceof Uint8Array ? glb : new Uint8Array(glb);
  if (bytes.byteLength < 20) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67) return null;
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = Math.min(bytes.byteLength, start + length);
    if (type === 0x4e4f534a) {
      try {
        return JSON.parse(new TextDecoder().decode(bytes.subarray(start, end))) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    offset = start + length;
  }
  return null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function extractGlbLayerZRanges(
  glb: ArrayBuffer | Uint8Array | null | undefined,
): GlbLayerZRange[] {
  if (!glb) return [];
  const json = glbJson(glb);
  const extensions = json?.extensions as Record<string, unknown> | undefined;
  const board = extensions?.BOARDUI_board as Record<string, unknown> | undefined;
  if (!board) return [];
  const ranges: GlbLayerZRange[] = [];
  const collect = (value: unknown, kind: GlbLayerZRange['kind']) => {
    if (!Array.isArray(value)) return;
    for (const item of value) {
      if (!item || typeof item !== 'object') continue;
      const layer = item as Record<string, unknown>;
      const id = typeof layer.id === 'string' ? layer.id : '';
      if (!id) continue;
      const zMin = finiteNumber(layer.zMin);
      const zMax = finiteNumber(layer.zMax);
      ranges.push({
        id,
        name: typeof layer.name === 'string' ? layer.name : id.replace(/^layer\//, ''),
        kind,
        zMin,
        zMax,
        zMinMm: zMin === null ? null : zMin * 1000,
        zMaxMm: zMax === null ? null : zMax * 1000,
        thicknessMm: zMin === null || zMax === null ? null : Math.max(0, (zMax - zMin) * 1000),
      });
    }
  };
  collect(board.layers, 'layer');
  collect(board.drills, 'drill');
  return ranges;
}

function mergeGlbLayerRanges(
  fromGlb: readonly GlbLayerZRange[],
  supplied: readonly GlbLayerZRange[],
): GlbLayerZRange[] {
  const byId = new Map<string, GlbLayerZRange>();
  for (const range of fromGlb) byId.set(range.id, range);
  for (const range of supplied) {
    const existing = byId.get(range.id);
    byId.set(range.id, existing ? { ...existing, ...range, name: range.name ?? existing.name } : range);
  }
  return [...byId.values()];
}

export function createConversionExceptionRecord(
  error: unknown,
  rawXmlText: string | null,
  stage: string | null,
  occurredAt = new Date().toISOString(),
): ConversionExceptionRecord {
  const err = error instanceof Error ? error : new Error(String(error));
  const message = err.message || String(error);
  const location =
    message.match(/\bline\s+(\d+)(?:\s*\(byte\s+(\d+)\))?/i) ??
    message.match(/\bline\s+(\d+)\b[^\n]*?\bbyte\s+(\d+)\b/i);
  const line = location ? Number(location[1]) : null;
  const offset = location?.[2] ? Number(location[2]) : null;
  let snippet: XmlSnippet | null = null;
  if (rawXmlText && (line !== null || offset !== null)) {
    const index = createLineIndex(rawXmlText);
    snippet = extractXmlSnippet(rawXmlText, index, { line, offset, contextLines: 5 });
  }
  return {
    name: err.name || 'Error',
    message,
    stack: err.stack ?? null,
    stage,
    line: snippet?.line ?? line,
    offset: snippet?.offset ?? offset,
    resolution: snippet ? 'exception-line' : 'unresolved',
    snippet,
    occurredAt,
  };
}

export function buildConversionDiagnosticBundle(
  options: BuildDiagnosticBundleOptions,
): ConversionDiagnosticBundle {
  const rawXmlText = options.rawXmlText ?? '';
  const warnings = options.warnings ?? [];
  const exception = options.exception ?? null;
  const needsIndex = Boolean(rawXmlText && (warnings.length > 0 || exception));
  const lineIndex = needsIndex ? createLineIndex(rawXmlText) : null;
  const symbolIndex =
    lineIndex && warnings.some((warning) => warning.line === undefined && warning.offset === undefined)
      ? buildSymbolIndex(rawXmlText)
      : undefined;

  const diagnosticWarnings: DiagnosticWarning[] = warnings.map((warning, index) => {
    const resolved = lineIndex
      ? resolveWarningSource(warning, rawXmlText, lineIndex, symbolIndex)
      : {
          resolution: 'unresolved' as const,
          line: warning.line ?? null,
          offset: warning.offset ?? null,
          charOffset: null,
          matchedSymbol: null,
          matchedTag: null,
          snippet: null,
        };
    return {
      id: `warning-${index + 1}`,
      index,
      source: warning.line !== undefined || warning.offset !== undefined ? 'reader' : 'converter',
      message: warning.message,
      occurrences: Math.max(1, Math.trunc(warning.occurrences) || 1),
      line: resolved.line,
      offset: resolved.offset,
      resolution: resolved.resolution,
      matchedSymbol: resolved.matchedSymbol,
      matchedTag: resolved.matchedTag,
      snippet: resolved.snippet,
      additionalOccurrences: [],
      additionalScanLimit: null,
    };
  });

  const glbLayers = mergeGlbLayerRanges(
    extractGlbLayerZRanges(options.glbBytes),
    options.glbLayers ?? [],
  );
  const headerSnapshot = lineIndex
    ? extractBoardHeaderSnapshot(rawXmlText, lineIndex, glbLayers)
    : { cadHeader: null, layers: [], specs: [], stackup: null, glbLayers };

  return {
    version: 1,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    fileName: options.fileName ?? null,
    boardName: options.boardName ?? null,
    rawXmlChars: rawXmlText.length,
    rawXmlBytes: lineIndex?.byteLength ?? new TextEncoder().encode(rawXmlText).byteLength,
    rawXmlLines: lineIndex?.lineCount ?? 0,
    uniqueWarningCount: diagnosticWarnings.length,
    totalOccurrences: diagnosticWarnings.reduce((sum, warning) => sum + warning.occurrences, 0),
    exceptionCount: exception ? 1 : 0,
    warnings: diagnosticWarnings,
    exception,
    headerSnapshot,
    redacted: false,
  };
}

const REDACTION_PRESERVED_TOKENS = new Set([
  'CONDUCTOR',
  'SIGNAL',
  'DIELECTRIC',
  'SOLDERMASK',
  'SILKSCREEN',
  'PASTEMASK',
  'DOCUMENT',
  'DRILL',
  'BOARD_OUTLINE',
  'MILLIMETER',
  'INCH',
  'MICRON',
  'MIL',
]);

export function redactDiagnosticBundle(
  bundle: ConversionDiagnosticBundle,
): ConversionDiagnosticBundle {
  if (bundle.redacted) return bundle;
  const clone = JSON.parse(JSON.stringify(bundle)) as ConversionDiagnosticBundle;
  const replacements = new Map<string, string>();
  let counter = 0;
  const replacementFor = (value: string): string => {
    const existing = replacements.get(value);
    if (existing) return existing;
    counter += 1;
    const replacement = `REDACTED_${counter}`;
    replacements.set(value, replacement);
    return replacement;
  };

  const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const redactValue = (value: string): string =>
    !value || REDACTION_PRESERVED_TOKENS.has(value.toUpperCase()) ? value : replacementFor(value);

  const redactXmlText = (text: string): string => {
    let out = text.replace(
      /\b(refDes|part|partNumber|package|net|netName|component|componentRef|layerOrGroupRef)\s*=\s*(["'])(.*?)\2/g,
      (_match, attr: string, quote: string, value: string) =>
        `${attr}=${quote}${redactValue(value)}${quote}`,
    );
    out = out.replace(
      /(<(?:Component|Net|Pin|Layer|StackupLayer)\b[^>]*?\bname\s*=\s*)(["'])(.*?)\2/g,
      (_match, prefix: string, quote: string, value: string) =>
        `${prefix}${quote}${redactValue(value)}${quote}`,
    );
    return out;
  };

  let singlePassRe: RegExp | null = null;
  let singlePassMap: Map<string, string> | null = null;
  const getSinglePassMatcher = () => {
    if (singlePassRe && singlePassMap) return { re: singlePassRe, map: singlePassMap };
    const map = new Map<string, string>();
    for (const [value, replacement] of replacements) {
      if (value.length >= 3) map.set(value, replacement);
    }
    if (map.size === 0) return null;
    const keys = [...map.keys()].sort((a, b) => b.length - a.length);
    singlePassRe = new RegExp(keys.map(escapeRegExp).join('|'), 'g');
    singlePassMap = map;
    return { re: singlePassRe, map: singlePassMap };
  };

  const redactMessage = (message: string): string => {
    let out = message;
    if (clone.fileName) out = out.split(clone.fileName).join('REDACTED_FILE');
    if (clone.boardName) out = out.split(clone.boardName).join('REDACTED_BOARD');
    out = out.replace(/`([^`]+)`/g, (match, token: string) =>
      REDACTION_PRESERVED_TOKENS.has(token.toUpperCase()) ? match : `\`${replacementFor(token)}\``,
    );
    out = out.replace(/'([^']+)'/g, (match, token: string) =>
      REDACTION_PRESERVED_TOKENS.has(token.toUpperCase()) ? match : `'${replacementFor(token)}'`,
    );
    singlePassRe = null;
    const matcher = getSinglePassMatcher();
    if (matcher) {
      out = out.replace(matcher.re, (hit) => matcher.map.get(hit) ?? hit);
    }
    return out;
  };

  const redactSnippet = (snippet: XmlSnippet | null) => {
    if (!snippet) return;
    snippet.sourceLine = redactXmlText(snippet.sourceLine);
    for (const line of snippet.lines) line.text = redactXmlText(line.text);
  };

  // First pass collects component/net/part/layer identifiers from XML so the same
  // values can be replaced consistently in warning messages.
  for (const warning of clone.warnings) {
    redactSnippet(warning.snippet);
    for (const occurrence of warning.additionalOccurrences) {
      occurrence.sourceLine = redactXmlText(occurrence.sourceLine);
      redactSnippet(occurrence.snippet);
    }
  }
  if (clone.exception) redactSnippet(clone.exception.snippet);
  if (clone.headerSnapshot.cadHeader) {
    clone.headerSnapshot.cadHeader.text = redactXmlText(clone.headerSnapshot.cadHeader.text);
  }
  for (const layer of clone.headerSnapshot.layers) layer.text = redactXmlText(layer.text);
  for (const spec of clone.headerSnapshot.specs) {
    if (spec.name) spec.name = redactValue(spec.name);
    for (const line of spec.lines) line.text = redactXmlText(line.text);
  }
  if (clone.headerSnapshot.stackup) {
    for (const line of clone.headerSnapshot.stackup.lines) line.text = redactXmlText(line.text);
  }
  for (const glbLayer of clone.headerSnapshot.glbLayers) {
    if (glbLayer.name) glbLayer.name = redactValue(glbLayer.name);
  }

  for (const warning of clone.warnings) {
    warning.message = redactMessage(warning.message);
    if (warning.matchedSymbol && replacements.has(warning.matchedSymbol)) {
      warning.matchedSymbol = replacements.get(warning.matchedSymbol) ?? warning.matchedSymbol;
    }
  }
  if (clone.exception) {
    clone.exception.message = redactMessage(clone.exception.message);
    if (clone.exception.stack) clone.exception.stack = redactMessage(clone.exception.stack);
  }
  clone.fileName = clone.fileName ? 'REDACTED_FILE' : null;
  clone.boardName = clone.boardName ? 'REDACTED_BOARD' : null;
  clone.redacted = true;
  return clone;
}

function csvCell(value: string | number | null | undefined): string {
  return escapeCsvCell(value === null || value === undefined ? '' : value);
}

export interface DiagnosticExportOptions {
  redact?: boolean;
}

function exportBundle(
  bundle: ConversionDiagnosticBundle,
  options: DiagnosticExportOptions,
): ConversionDiagnosticBundle {
  return options.redact ? redactDiagnosticBundle(bundle) : bundle;
}

export function serializeDiagnosticBundleJson(
  bundle: ConversionDiagnosticBundle,
  options: DiagnosticExportOptions = {},
): string {
  return JSON.stringify(exportBundle(bundle, options), null, 2);
}

export function serializeDiagnosticWarningsCsv(
  bundle: ConversionDiagnosticBundle,
  options: DiagnosticExportOptions = {},
): string {
  const data = exportBundle(bundle, options);
  const rows: string[] = [
    ['occurrences', 'line', 'offset', 'source', 'resolution', 'message', 'source_line']
      .map(csvCell)
      .join(','),
  ];
  for (const warning of data.warnings) {
    rows.push(
      [
        warning.occurrences,
        warning.line,
        warning.offset,
        warning.source,
        warning.resolution,
        warning.message,
        warning.snippet?.sourceLine ?? '',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  if (data.exception) {
    rows.push(
      [
        1,
        data.exception.line,
        data.exception.offset,
        'exception',
        data.exception.resolution,
        data.exception.message,
        data.exception.snippet?.sourceLine ?? '',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return rows.join('\n');
}

function markdownSnippet(snippet: XmlSnippet | null): string[] {
  if (!snippet) return ['_No XML source line resolved._'];
  const lines = ['```xml'];
  for (const line of snippet.lines) {
    lines.push(`${line.isTarget ? '>' : ' '} ${line.line}: ${line.text}`);
  }
  lines.push('```');
  if (snippet.lineTruncated) lines.push('_Target line was windowed because it exceeds 400 characters._');
  return lines;
}

export const MAX_MARKDOWN_ADDITIONAL_OCCURRENCES = 20;

export function serializeDiagnosticReportMarkdown(
  bundle: ConversionDiagnosticBundle,
  options: DiagnosticExportOptions = {},
): string {
  const data = exportBundle(bundle, options);
  const out: string[] = [
    '# PCB Conversion Debug Report',
    '',
    `- Generated: ${data.generatedAt}`,
    `- File: ${data.fileName ?? 'unknown'}`,
    `- Board: ${data.boardName ?? 'unknown'}`,
    `- XML: ${data.rawXmlLines.toLocaleString()} lines, ${data.rawXmlBytes.toLocaleString()} bytes`,
    `- Warnings: ${data.uniqueWarningCount.toLocaleString()} unique, ${data.totalOccurrences.toLocaleString()} total occurrences`,
    `- Exceptions: ${data.exceptionCount}`,
    `- Redacted: ${data.redacted ? 'yes' : 'no'}`,
    '',
  ];

  if (data.exception) {
    out.push(
      '## Exception',
      '',
      `- Name: ${data.exception.name}`,
      `- Stage: ${data.exception.stage ?? 'unknown'}`,
      `- Resolution: ${data.exception.resolution}`,
      `- Line: ${data.exception.line ?? 'unknown'}`,
      `- Byte offset: ${data.exception.offset ?? 'unknown'}`,
      '',
      data.exception.message,
      '',
      ...markdownSnippet(data.exception.snippet),
      '',
    );
    if (data.exception.stack) out.push('### Stack', '', '```text', data.exception.stack, '```', '');
  }

  out.push('## Board Header & Stackup Snapshot', '');
  if (data.headerSnapshot.cadHeader) {
    out.push(
      '### CadHeader',
      '',
      '```xml',
      `${data.headerSnapshot.cadHeader.line}: ${data.headerSnapshot.cadHeader.text}`,
      '```',
      '',
    );
  }
  if (data.headerSnapshot.layers.length > 0) {
    out.push('### Layer Declarations', '', '```xml');
    for (const layer of data.headerSnapshot.layers) out.push(`${layer.line}: ${layer.text}`);
    out.push('```', '');
  }
  if (data.headerSnapshot.specs.length > 0) {
    out.push('### Specs', '');
    for (const spec of data.headerSnapshot.specs) {
      out.push(`#### ${spec.name ?? 'Spec'} (line ${spec.line})`, '', '```xml');
      for (const line of spec.lines) out.push(`${line.line}: ${line.text}`);
      out.push('```', '');
      if (spec.truncated) out.push('_Spec snapshot truncated._', '');
    }
  }
  if (data.headerSnapshot.stackup) {
    out.push(
      `### Stackup (lines ${data.headerSnapshot.stackup.startLine}-${data.headerSnapshot.stackup.endLine})`,
      '',
      '```xml',
    );
    for (const line of data.headerSnapshot.stackup.lines) out.push(`${line.line}: ${line.text}`);
    out.push('```', '');
    if (data.headerSnapshot.stackup.truncated) out.push('_Stackup snapshot truncated._', '');
  }
  if (data.headerSnapshot.glbLayers.length > 0) {
    out.push(
      '### GLB BOARDUI Layer Z-Ranges',
      '',
      '| Layer | Kind | zMin (mm) | zMax (mm) | Thickness (mm) |',
      '|---|---|---:|---:|---:|',
    );
    for (const layer of data.headerSnapshot.glbLayers) {
      out.push(
        `| ${layer.name ?? layer.id} | ${layer.kind} | ${layer.zMinMm?.toFixed(4) ?? ''} | ${layer.zMaxMm?.toFixed(4) ?? ''} | ${layer.thicknessMm?.toFixed(4) ?? ''} |`,
      );
    }
    out.push('');
  }

  out.push('## Warnings', '');
  if (data.warnings.length === 0) out.push('_No conversion warnings._', '');
  for (const warning of data.warnings) {
    out.push(
      `### ${warning.index + 1}. ${warning.message}`,
      '',
      `- Source: ${warning.source}`,
      `- Occurrences: ${warning.occurrences}`,
      `- Resolution: ${warning.resolution}`,
      `- Line: ${warning.line ?? 'unknown'}`,
      `- Byte offset: ${warning.offset ?? 'unknown'}`,
    );
    if (warning.matchedSymbol) {
      out.push(`- Matched symbol: \`${warning.matchedSymbol}\` in <${warning.matchedTag ?? 'unknown'}>`);
    }
    out.push('', ...markdownSnippet(warning.snippet), '');
    if (warning.additionalOccurrences.length > 0) {
      const shown = warning.additionalOccurrences.slice(0, MAX_MARKDOWN_ADDITIONAL_OCCURRENCES);
      const omitted = warning.additionalOccurrences.length - shown.length;
      out.push('Additional sampled occurrences:', '');
      for (const occurrence of shown) {
        out.push(`- Line ${occurrence.line}: \`${occurrence.sourceLine}\``);
      }
      if (omitted > 0) {
        out.push(
          `- _...and ${omitted} more sampled occurrence(s) omitted (showing first ${MAX_MARKDOWN_ADDITIONAL_OCCURRENCES})._`,
        );
      }
      out.push('');
    }
  }
  return out.join('\n');
}

export type DiagnosticFilterSource = 'all' | DiagnosticSource;
export type DiagnosticSort = 'occurrences-desc' | 'line-asc' | 'message';

export function filterDiagnosticWarnings(
  warnings: readonly DiagnosticWarning[],
  query: string,
  source: DiagnosticFilterSource,
  sort: DiagnosticSort,
): DiagnosticWarning[] {
  const needle = query.trim().toLowerCase();
  const filtered = warnings.filter((warning) => {
    if (source !== 'all' && warning.source !== source) return false;
    if (!needle) return true;
    return (
      warning.message.toLowerCase().includes(needle) ||
      String(warning.line ?? '').includes(needle) ||
      (warning.snippet?.sourceLine.toLowerCase().includes(needle) ?? false)
    );
  });
  return [...filtered].sort((a, b) => {
    if (sort === 'line-asc') {
      return (a.line ?? Number.MAX_SAFE_INTEGER) - (b.line ?? Number.MAX_SAFE_INTEGER) || a.index - b.index;
    }
    if (sort === 'message') return a.message.localeCompare(b.message) || a.index - b.index;
    return b.occurrences - a.occurrences || a.index - b.index;
  });
}

export function formatCompactCount(value: number): string {
  if (value < 1000) return String(value);
  if (value < 10000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  if (value < 1000000) return `${Math.round(value / 1000)}k`;
  return `${(value / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
}
