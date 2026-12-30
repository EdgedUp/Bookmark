/**
 * Import preflight validation and specific failure classification.
 *
 * Keeps the hard size limit well above real large boards (e.g. the 20.6 MB
 * testcase10-RevC-Full.xml sample) and classifies common failure modes so
 * users always get actionable, unambiguous messages (and Retry where useful).
 */

/** Warn threshold (50 MiB): prompt user and skip speculative background prewarm. */
export const LARGE_XML_WARN_BYTES = 50 * 1024 * 1024;
/** Hard limit (150 MiB): reject before attempting full UTF-8 / WASM allocation. */
export const HARD_MAX_XML_BYTES = 150 * 1024 * 1024;

export const PREFLIGHT_HEAD_BYTES = 64 * 1024;
export const PREFLIGHT_TAIL_BYTES = 16 * 1024;
/** Adaptive slice expansion cap for huge header/trailing comments. */
export const PREFLIGHT_MAX_SLICE_BYTES = 8 * 1024 * 1024;

export const SUPPORTED_IPC2581_REVISIONS = ['A', 'B', 'C', 'D'] as const;

export type ImportFailureKind =
  | 'not-ipc2581'
  | 'truncated-xml'
  | 'unsupported-revision'
  | 'file-too-large'
  | 'worker-crash'
  | 'out-of-memory'
  | 'converter-busy'
  | 'unknown';

export interface ClassifiedImportError {
  kind: ImportFailureKind;
  title: string;
  message: string;
  detail: string;
  retryable: boolean;
  hardBlocked: boolean;
}

export class BoardImportError extends Error {
  readonly classified: ClassifiedImportError;

  constructor(classified: ClassifiedImportError, cause?: unknown) {
    super(classified.message, cause !== undefined ? { cause } : undefined);
    this.name = 'BoardImportError';
    this.classified = classified;
  }
}

export interface PreflightResult {
  ok: true;
  revision: string | null;
  warnLargeFile: boolean;
}

export interface PreflightFailure {
  ok: false;
  error: ClassifiedImportError;
}

const IPC_ROOT_OPEN_RE = /<(?:[A-Za-z_][\w.-]*:)?IPC-2581(?=[\s/>])([^>]*)>/;
const IPC_ROOT_CLOSE_RE = /<\/(?:[A-Za-z_][\w.-]*:)?IPC-2581\s*>/;
const IPC_ROOT_SELF_CLOSE_RE = /<(?:[A-Za-z_][\w.-]*:)?IPC-2581\b[^>]*\/>/;
const REVISION_ATTR_RE = /\brevision\s*=\s*(?:"([^"]*)"|'([^']*)')/i;

function formatMiB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function stripCommentsAndCdataPrefix(text: string): string {
  let out = text.replace(/^\uFEFF/, '');
  // Remove comments so a commented-out <IPC-2581> tag cannot pass preflight.
  out = out.replace(/<!--[\s\S]*?-->/g, '');
  // If an unclosed comment/CDATA swallows the rest of the header, keep it visible for truncation detection.
  return out;
}

/**
 * Validates file size and IPC-2581 XML framing using only head/tail slices,
 * so invalid or oversize replacement imports fail fast without disturbing
 * the currently loaded board or allocating the full document in memory.
 */
export function preflightValidateIpc2581(
  fileMeta: { name: string; size: number },
  xmlHead?: string,
  xmlTail?: string,
): PreflightResult | PreflightFailure {
  if (fileMeta.size > HARD_MAX_XML_BYTES) {
    return {
      ok: false,
      error: {
        kind: 'file-too-large',
        title: 'File exceeds maximum supported size',
        message: `"${fileMeta.name}" is ${formatMiB(fileMeta.size)}, exceeding the ${formatMiB(HARD_MAX_XML_BYTES)} hard limit.`,
        detail:
          'Browser WebAssembly memory cannot reliably convert IPC-2581 exports above this size. Re-export with fewer redundant copper/silk layers or split the panel into a single board step.',
        retryable: false,
        hardBlocked: true,
      },
    };
  }

  const warnLargeFile = fileMeta.size > LARGE_XML_WARN_BYTES;
  if (xmlHead === undefined) {
    return { ok: true, revision: null, warnLargeFile };
  }

  const cleanHead = stripCommentsAndCdataPrefix(xmlHead);
  const trimmedHead = cleanHead.trim();

  if (trimmedHead.length === 0) {
    return {
      ok: false,
      error: {
        kind: 'not-ipc2581',
        title: 'Empty or non-IPC-2581 file',
        message: `"${fileMeta.name}" is empty or contains no IPC-2581 root element.`,
        detail: 'Expected an IPC-2581 .xml or .cvg file containing an <IPC-2581> root element.',
        retryable: false,
        hardBlocked: true,
      },
    };
  }

  const rootMatch = IPC_ROOT_OPEN_RE.exec(cleanHead);
  if (!rootMatch) {
    // Slice may end inside a huge header comment/PI/CDATA before the root;
    // that is not proof of a non-IPC file. Defer to full parse (which will
    // classify a genuinely truncated comment) instead of false-rejecting.
    const unclosedHeader =
      xmlHead.lastIndexOf('<!--') > xmlHead.lastIndexOf('-->') ||
      xmlHead.lastIndexOf('<![CDATA[') > xmlHead.lastIndexOf(']]>') ||
      xmlHead.lastIndexOf('<?') > xmlHead.lastIndexOf('?>');
    if (unclosedHeader && fileMeta.size > xmlHead.length) {
      return { ok: true, revision: null, warnLargeFile };
    }
    const looksTruncatedBeforeRootEnd = /<(?:[A-Za-z_][\w.-]*:)?IPC-2581\b/.test(cleanHead) && !cleanHead.includes('>', cleanHead.indexOf('IPC-2581'));
    if (looksTruncatedBeforeRootEnd) {
      return {
        ok: false,
        error: {
          kind: 'truncated-xml',
          title: 'Truncated IPC-2581 XML',
          message: `"${fileMeta.name}" appears to be cut off inside the <IPC-2581> opening tag.`,
          detail: 'Check that the export completed and the file was not partially copied or downloaded.',
          retryable: false,
          hardBlocked: true,
        },
      };
    }
    return {
      ok: false,
      error: {
        kind: 'not-ipc2581',
        title: 'Not an IPC-2581 file',
        message: `"${fileMeta.name}" does not contain an <IPC-2581> root element.`,
        detail: 'Supported inputs are IPC-2581 (.xml, .cvg), pre-converted .glb, or Board Snapshot (.zip). ODB++, Gerber, KiCad PCB, and HTML/JSON files cannot be imported directly.',
        retryable: false,
        hardBlocked: true,
      },
    };
  }

  const rawAttrs = rootMatch[1] ?? '';
  const revMatch = REVISION_ATTR_RE.exec(rawAttrs);
  const revision = revMatch ? (revMatch[1] ?? revMatch[2] ?? '').trim() : null;
  if (revision && !/^[A-D]$/i.test(revision)) {
    return {
      ok: false,
      error: {
        kind: 'unsupported-revision',
        title: 'Unsupported IPC-2581 revision',
        message: `"${fileMeta.name}" declares IPC-2581 revision "${revision}", which is not supported.`,
        detail: `Supported IPC-2581 revisions are ${SUPPORTED_IPC2581_REVISIONS.join(', ')}. Re-export the board targeting revision B or C.`,
        retryable: false,
        hardBlocked: true,
      },
    };
  }

  // Check tail for proper </IPC-2581> closure (or self-closing root).
  if (xmlTail !== undefined && !IPC_ROOT_SELF_CLOSE_RE.test(cleanHead)) {
    const cleanTail = stripCommentsAndCdataPrefix(xmlTail);
    const hasClosingTag = IPC_ROOT_CLOSE_RE.test(cleanTail);
    const unclosedComment = cleanTail.lastIndexOf('<!--') > cleanTail.lastIndexOf('-->');
    const unclosedCdata = cleanTail.lastIndexOf('<![CDATA[') > cleanTail.lastIndexOf(']]>');
    const trailingOpenAngle = cleanTail.lastIndexOf('<') > cleanTail.lastIndexOf('>');
    // Tail slice may start inside a huge trailing comment/CDATA whose
    // closing root tag lies before the slice. Defer to full parse rather
    // than false-rejecting as truncated.
    const tailStartsInsideComment =
      !hasClosingTag &&
      (cleanTail.includes('-->') || cleanTail.includes(']]>')) &&
      !/<\/?[A-Za-z_]/.test(cleanTail.slice(0, Math.max(cleanTail.indexOf('-->'), cleanTail.indexOf(']]>'))));
    if (tailStartsInsideComment && fileMeta.size > (xmlTail?.length ?? 0)) {
      return { ok: true, revision: revision ? revision.toUpperCase() : null, warnLargeFile };
    }
    if (!hasClosingTag || unclosedComment || unclosedCdata || trailingOpenAngle) {
      return {
        ok: false,
        error: {
          kind: 'truncated-xml',
          title: 'Truncated or incomplete XML',
          message: `"${fileMeta.name}" is missing a valid closing </IPC-2581> tag and appears truncated.`,
          detail: 'The file ends mid-element, mid-comment, or before the root document closes. Re-export the IPC-2581 file and verify disk/transfer completion.',
          retryable: false,
          hardBlocked: true,
        },
      };
    }
  }

  return { ok: true, revision: revision ? revision.toUpperCase() : null, warnLargeFile };
}

/**
 * Reads only the head and tail slices of a `File` / `Blob` for preflight checks.
 */
export async function readPreflightSlices(
  file: Pick<Blob, 'size' | 'slice'>,
): Promise<{ head: string; tail: string }> {
  if (file.size <= PREFLIGHT_HEAD_BYTES) {
    const head = await file.slice(0, file.size).text();
    return { head, tail: head };
  }
  // Expand adaptively (doubling, capped) while the head slice ends inside
  // a comment/PI/CDATA with no root yet, or the tail slice shows no root
  // close (huge trailing comment) — valid files must not false-reject.
  let headEnd = PREFLIGHT_HEAD_BYTES;
  let head = await file.slice(0, headEnd).text();
  while (
    headEnd < Math.min(file.size, PREFLIGHT_MAX_SLICE_BYTES) &&
    !IPC_ROOT_OPEN_RE.test(stripCommentsAndCdataPrefix(head)) &&
    (head.lastIndexOf('<!--') > head.lastIndexOf('-->') ||
      head.lastIndexOf('<?') > head.lastIndexOf('?>') ||
      head.lastIndexOf('<![CDATA[') > head.lastIndexOf(']]>'))
  ) {
    headEnd = Math.min(file.size, PREFLIGHT_MAX_SLICE_BYTES, headEnd * 2);
    head = await file.slice(0, headEnd).text();
  }
  let tailBytes = PREFLIGHT_TAIL_BYTES;
  let tail = await file.slice(file.size - tailBytes, file.size).text();
  while (
    tailBytes < Math.min(file.size, PREFLIGHT_MAX_SLICE_BYTES) &&
    !IPC_ROOT_CLOSE_RE.test(stripCommentsAndCdataPrefix(tail))
  ) {
    tailBytes = Math.min(file.size, PREFLIGHT_MAX_SLICE_BYTES, tailBytes * 2);
    tail = await file.slice(file.size - tailBytes, file.size).text();
  }
  return { head, tail };
}

export function isWorkerCrashError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /worker\s+(crashed|failed|terminated|error)|unexpected worker error|script error/i.test(msg);
}

export function isOutOfMemoryError(err: unknown): boolean {
  if (typeof RangeError !== 'undefined' && err instanceof RangeError) {
    return /allocation|memory|size|length|heap|stack/i.test(err.message);
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /out of memory|memory access out of bounds|cannot enlarge memory|allocation failed|wasm.*oom|invalid array length|array buffer allocation/i.test(msg);
}

export function classifyImportError(
  err: unknown,
  context?: { fileName?: string | null; fileSize?: number; stage?: string; xmlText?: string | null },
): ClassifiedImportError {
  if (err instanceof BoardImportError) return err.classified;

  const rawMsg = err instanceof Error ? err.message : String(err);
  const nameText = context?.fileName ? `"${context.fileName}"` : 'the file';

  if (/borrowed|ownership of Rust/i.test(rawMsg)) {
    return {
      kind: 'converter-busy',
      title: 'Converter still busy',
      message: 'The WebAssembly converter was still finishing the previous load.',
      detail: 'Wait a moment and click Retry. If it persists, reload the page and load the file once.',
      retryable: true,
      hardBlocked: false,
    };
  }

  if (isOutOfMemoryError(err)) {
    return {
      kind: 'out-of-memory',
      title: 'Out of memory during import',
      message: `The browser ran out of memory while converting ${nameText}${context?.stage ? ` (${context.stage})` : ''}.`,
      detail: 'Close other heavy tabs or simplify the IPC-2581 export (fewer redundant pour polygons or split panel steps) and try again.',
      retryable: false,
      hardBlocked: true,
    };
  }

  if (isWorkerCrashError(err)) {
    return {
      kind: 'worker-crash',
      title: 'Parse worker crashed',
      message: `The background parse worker crashed while importing ${nameText}${context?.stage ? ` during ${context.stage}` : ''}.`,
      detail: 'Click Retry to restart the worker and re-run the import. Your previous board (if any) was kept intact.',
      retryable: true,
      hardBlocked: false,
    };
  }

  if (/unexpected end|premature end|truncated|unclosed|incomplete xml/i.test(rawMsg)) {
    return {
      kind: 'truncated-xml',
      title: 'Truncated or incomplete XML',
      message: `${nameText} appears truncated or ended before completing valid XML.`,
      detail: rawMsg,
      retryable: false,
      hardBlocked: true,
    };
  }

  if (/not an ipc-?2581|missing.*ipc-?2581|invalid root/i.test(rawMsg)) {
    return {
      kind: 'not-ipc2581',
      title: 'Not an IPC-2581 file',
      message: `${nameText} does not appear to be a valid IPC-2581 document.`,
      detail: rawMsg,
      retryable: false,
      hardBlocked: true,
    };
  }

  if (/unsupported.*revision|revision.*unsupported/i.test(rawMsg)) {
    return {
      kind: 'unsupported-revision',
      title: 'Unsupported IPC-2581 revision',
      message: rawMsg,
      detail: `Supported IPC-2581 revisions are ${SUPPORTED_IPC2581_REVISIONS.join(', ')}.`,
      retryable: false,
      hardBlocked: true,
    };
  }

  if (/exceeds.*limit|file.*too large|maximum.*size/i.test(rawMsg)) {
    return {
      kind: 'file-too-large',
      title: 'File exceeds maximum supported size',
      message: rawMsg,
      detail: `Hard limit is ${formatMiB(HARD_MAX_XML_BYTES)}.`,
      retryable: false,
      hardBlocked: true,
    };
  }

  return {
    kind: 'unknown',
    title: 'Board import failed',
    message: rawMsg || `Could not import ${nameText}.`,
    detail: context?.stage ? `Failed during: ${context.stage}` : 'Inspect diagnostics for details.',
    retryable: true,
    hardBlocked: false,
  };
}
