/**
 * Presentation generator panel: audience/theme/redaction/section controls,
 * a live HTML/CSS slide preview with thumbnail strip + speaker notes, and
 * PPTX/PDF/HTML/Markdown/JSON/CSV export. Slide SVGs render through
 * `<img src="data:image/svg+xml…">` — never innerHTML — so the panel keeps
 * the studio's zero-innerHTML / file:// guardrails.
 *
 * Options persist per board in localStorage. Generating optionally captures
 * the five standard 3D views from the live viewer (see capture.ts); the
 * camera/explode/layers are restored by the capture helper.
 */
import { recordRender } from '../../utils/renderPerf';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileBarChart,
  Presentation,
  RefreshCw,
  StickyNote,
} from 'lucide-react';
import { isValidBoardKey, readBoardStorageJson, writeBoardStorageJson } from '../../utils/boardStorage';
import { downloadBlobFile, downloadTextFile } from '../../utils/exportPipeline';
import { captureBoardViews, rasterizeDeckSvgs, svgDataUrl } from './capture';
import { buildPresentationData, type PresentationInput } from './data';
import { AUDIENCE_PRESETS, buildDeck } from './deck';
import {
  deckAppendixJson,
  deckTablesCsv,
  deckToHtml,
  deckToMarkdown,
  deckToPdf,
  deckToPptx,
  presentationFileName,
} from './exporters';
import {
  DECK_THEMES,
  SECTION_IDS,
  SECTION_LABELS,
  type AudiencePreset,
  type Deck,
  type DeckTheme,
  type DeckThemeId,
  type PresentationData,
  type PresentationOptions,
  type RedactionOptions,
  type Slide,
  type SlideElement,
} from './types';

export interface PresentationPanelProps {
  boardName: string;
  /** Stable per-board key (SHA-256 when available) for option persistence. */
  boardKey: string;
  /** Fully assembled data input from App state/memos; null before board load. */
  input: PresentationInput | null;
  getViewer: () => BoardViewerElement | null;
  onToast?: (msg: string) => void;
}

type ExportKind = 'pptx' | 'pdf' | 'html' | 'md' | 'json' | 'csv';

const EXPORT_BUTTONS: Array<{ kind: ExportKind; label: string; ext: string; mime: string }> = [
  { kind: 'pptx', label: 'PPTX', ext: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  { kind: 'pdf', label: 'PDF', ext: 'pdf', mime: 'application/pdf' },
  { kind: 'html', label: 'HTML', ext: 'html', mime: 'text/html;charset=utf-8' },
  { kind: 'md', label: 'Markdown', ext: 'md', mime: 'text/markdown;charset=utf-8' },
  { kind: 'json', label: 'Appendix JSON', ext: 'json', mime: 'application/json;charset=utf-8' },
  { kind: 'csv', label: 'Tables CSV', ext: 'csv', mime: 'text/csv;charset=utf-8' },
];

const STORAGE_PREFIX = 'dla-pcb3d-presentation-v1:';
const AUDIENCE_IDS = Object.keys(AUDIENCE_PRESETS) as AudiencePreset[];
const THEME_IDS = Object.keys(DECK_THEMES) as DeckThemeId[];
const REDACTION_FIELDS: Array<{ key: keyof RedactionOptions; label: string }> = [
  { key: 'boardName', label: 'Board name' },
  { key: 'netNames', label: 'Net names' },
  { key: 'partNumbers', label: 'Part numbers' },
  { key: 'refDes', label: 'RefDes' },
];

interface PersistedOptions {
  options: PresentationOptions;
  includeCaptures: boolean;
}

function defaultOptions(boardName: string): PresentationOptions {
  return {
    title: boardName ? `${boardName} — Engineering Presentation` : '',
    subtitle: 'IPC-2581 board review',
    author: '',
    classification: 'Internal',
    revision: '',
    audience: 'design-review',
    theme: 'dark-engineering',
    redaction: { boardName: false, netNames: false, partNumbers: false, refDes: false },
    includedSections: null,
    dateIso: new Date().toISOString(),
  };
}

function loadPersisted(boardKey: string, boardName: string): PersistedOptions {
  const fallback: PersistedOptions = { options: defaultOptions(boardName), includeCaptures: true };
  if (!isValidBoardKey(boardKey)) return fallback;
  try {
    const parsed = readBoardStorageJson<Partial<PersistedOptions>>('presentation', boardKey, {
      legacyKey: STORAGE_PREFIX + boardKey,
    });
    if (!parsed) return fallback;
    const o = (parsed.options ?? {}) as Partial<PresentationOptions>;
    const sections = Array.isArray(o.includedSections)
      ? o.includedSections.filter((s): s is string => SECTION_IDS.includes(s as typeof SECTION_IDS[number]))
      : null;
    return {
      includeCaptures: parsed.includeCaptures !== false,
      options: {
        ...fallback.options,
        title: typeof o.title === 'string' && o.title ? o.title : fallback.options.title,
        subtitle: typeof o.subtitle === 'string' ? o.subtitle : fallback.options.subtitle,
        author: typeof o.author === 'string' ? o.author : '',
        classification: typeof o.classification === 'string' ? o.classification : 'Internal',
        revision: typeof o.revision === 'string' ? o.revision : '',
        audience: AUDIENCE_IDS.includes(o.audience as AudiencePreset)
          ? (o.audience as AudiencePreset)
          : 'design-review',
        theme: THEME_IDS.includes(o.theme as DeckThemeId) ? (o.theme as DeckThemeId) : 'dark-engineering',
        redaction: {
          boardName: Boolean(o.redaction?.boardName),
          netNames: Boolean(o.redaction?.netNames),
          partNumbers: Boolean(o.redaction?.partNumbers),
          refDes: Boolean(o.redaction?.refDes),
        },
        includedSections: sections,
        dateIso: new Date().toISOString(),
      },
    };
  } catch {
    return fallback;
  }
}


const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const inputCls =
  'w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none';
const labelCls = 'mb-0.5 block text-[11px] font-medium text-slate-400';
const sectionTitleCls = 'text-[11px] font-semibold uppercase tracking-wide text-slate-400';
const btnCls =
  'inline-flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50';

/* ------------------------------------------------------------------ */
/* Slide preview rendering (HTML/CSS mirror of the exported deck)     */
/* ------------------------------------------------------------------ */

const CALLOUT_TONES: Record<string, (t: DeckTheme) => string> = {
  info: (t) => t.accent,
  warn: (t) => t.warn,
  danger: (t) => t.danger,
  good: (t) => t.good,
};

function SvgElementView({ element, theme }: { element: Extract<SlideElement, { kind: 'svg' }>; theme: DeckTheme }) {
  const src = useMemo(() => svgDataUrl(element.svg), [element.svg]);
  return (
    <figure className="min-w-0">
      <img
        src={src}
        alt={element.caption ?? 'Board visual'}
        className="max-h-64 w-full rounded object-contain"
        style={{ background: theme.panel, border: `1px solid ${theme.line}` }}
      />
      {element.caption && (
        <figcaption className="mt-0.5 text-[9px]" style={{ color: theme.muted }}>
          {element.caption}
        </figcaption>
      )}
    </figure>
  );
}

function ElementView({ element, deck }: { element: SlideElement; deck: Deck }) {
  const theme = deck.theme;
  switch (element.kind) {
    case 'metrics':
      return (
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {element.metrics.map((m, i) => (
            <div
              key={`${m.label}-${i}`}
              className="rounded px-2 py-1.5"
              style={{ background: theme.panel, border: `1px solid ${theme.line}` }}
            >
              <div className="text-[9px] uppercase tracking-wide" style={{ color: theme.muted }}>
                {m.label}
              </div>
              <div className="text-[13px] font-semibold leading-tight" style={{ color: theme.ink }}>
                {m.value}
              </div>
              {m.sub && (
                <div className="text-[9px] leading-tight" style={{ color: theme.muted }}>
                  {m.sub}
                </div>
              )}
              {m.provenance && (
                <div className="text-[8px] uppercase tracking-wide" style={{ color: theme.accent }}>
                  {m.provenance}
                </div>
              )}
            </div>
          ))}
        </div>
      );
    case 'bullets':
      return (
        <ul
          className={`list-disc space-y-0.5 pl-4 text-[11px] leading-snug ${element.columns === 2 ? 'columns-2 gap-4' : ''}`}
          style={{ color: theme.ink }}
        >
          {element.items.map((item, i) => (
            <li key={i} className="break-inside-avoid">
              {item}
            </li>
          ))}
        </ul>
      );
    case 'table':
      return (
        <figure className="min-w-0">
          <div className="max-h-56 overflow-auto rounded" style={{ border: `1px solid ${theme.line}` }}>
            <table className="w-full border-collapse text-[10px] leading-tight">
              <thead>
                <tr style={{ background: theme.panel }}>
                  {element.columns.map((col, i) => (
                    <th
                      key={i}
                      className={`px-1.5 py-1 font-semibold ${element.numericCols?.includes(i) ? 'text-right' : 'text-left'}`}
                      style={{ color: theme.accent, borderBottom: `1px solid ${theme.line}` }}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {element.rows.map((row, r) => (
                  <tr key={r} style={r % 2 ? { background: theme.panel } : undefined}>
                    {row.map((cell, c) => (
                      <td
                        key={c}
                        className={`px-1.5 py-0.5 ${element.numericCols?.includes(c) ? 'text-right tabular-nums' : 'text-left'}`}
                        style={{ color: theme.ink }}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {element.caption && (
            <figcaption className="mt-0.5 text-[9px]" style={{ color: theme.muted }}>
              {element.caption}
            </figcaption>
          )}
        </figure>
      );
    case 'image': {
      const src = deck.images[element.imageKey];
      return (
        <figure className="min-w-0">
          {src ? (
            <img
              src={src}
              alt={element.caption ?? element.imageKey}
              className="max-h-64 w-full rounded object-contain"
              style={{ background: theme.panel, border: `1px solid ${theme.line}` }}
            />
          ) : (
            <div
              className="flex h-32 items-center justify-center rounded text-[11px]"
              style={{ background: theme.panel, border: `1px dashed ${theme.line}`, color: theme.muted }}
            >
              3D capture unavailable ({element.imageKey}) — regenerate with captures enabled
            </div>
          )}
          {element.caption && (
            <figcaption className="mt-0.5 text-[9px]" style={{ color: theme.muted }}>
              {element.caption}
            </figcaption>
          )}
        </figure>
      );
    }
    case 'svg':
      return <SvgElementView element={element} theme={theme} />;
    case 'bars': {
      const max = Math.max(1e-9, ...element.bars.map((b) => Math.abs(b.value)));
      return (
        <div className="space-y-1">
          {element.title && (
            <div className="text-[10px] font-semibold" style={{ color: theme.muted }}>
              {element.title}
            </div>
          )}
          {element.bars.map((bar, i) => (
            <div key={`${bar.label}-${i}`} className="flex items-center gap-1.5 text-[10px]">
              <span className="w-24 shrink-0 truncate text-right" style={{ color: theme.muted }} title={bar.label}>
                {bar.label}
              </span>
              <span className="h-2.5 min-w-0 flex-1 rounded-sm" style={{ background: theme.panel }}>
                <span
                  className="block h-full rounded-sm"
                  style={{
                    width: `${Math.max(1, (Math.abs(bar.value) / max) * 100)}%`,
                    background: bar.color ?? theme.accent,
                  }}
                />
              </span>
              <span className="w-16 shrink-0 tabular-nums" style={{ color: theme.ink }}>
                {bar.display}
              </span>
            </div>
          ))}
        </div>
      );
    }
    case 'callout': {
      const color = (CALLOUT_TONES[element.tone] ?? CALLOUT_TONES.info)(theme);
      return (
        <div
          className="rounded px-2 py-1.5"
          style={{ background: theme.panel, borderLeft: `3px solid ${color}` }}
          role="note"
        >
          <div className="text-[11px] font-semibold" style={{ color }}>
            {element.title}
          </div>
          <div className="text-[11px] leading-snug" style={{ color: theme.ink }}>
            {element.text}
          </div>
        </div>
      );
    }
    case 'columns':
      return (
        <div className="grid grid-cols-2 items-start gap-2">
          <div className="min-w-0 space-y-2">
            {element.left.map((el, i) => (
              <ElementView key={i} element={el} deck={deck} />
            ))}
          </div>
          <div className="min-w-0 space-y-2">
            {element.right.map((el, i) => (
              <ElementView key={i} element={el} deck={deck} />
            ))}
          </div>
        </div>
      );
    default:
      return null;
  }
}

function SlideView({ slide, deck, index }: { slide: Slide; deck: Deck; index: number }) {
  const theme = deck.theme;
  return (
    <article
      data-testid="presentation-slide"
      data-slide-id={slide.id}
      data-slide-section={slide.section}
      aria-label={`Slide ${index + 1}: ${slide.title}`}
      className="flex aspect-video w-full flex-col overflow-hidden rounded-lg p-3 shadow-lg"
      style={{ background: theme.bg, color: theme.ink, fontFamily: theme.bodyFont, border: `1px solid ${theme.line}` }}
    >
      <header className="mb-2 shrink-0">
        {slide.kicker && (
          <div className="text-[9px] font-semibold uppercase tracking-[0.14em]" style={{ color: theme.accent }}>
            {slide.kicker}
            {slide.appendix ? ' · Appendix' : ''}
          </div>
        )}
        <h3
          className="text-base font-bold leading-tight"
          style={{ fontFamily: theme.titleFont, color: theme.ink }}
        >
          {slide.title}
        </h3>
        {slide.subtitle && (
          <p className="text-[11px] leading-snug" style={{ color: theme.muted }}>
            {slide.subtitle}
          </p>
        )}
      </header>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
        {slide.elements.map((el, i) => (
          <ElementView key={i} element={el} deck={deck} />
        ))}
      </div>
      <footer
        className="mt-2 flex shrink-0 items-center justify-between text-[8px] uppercase tracking-wide"
        style={{ color: theme.muted, borderTop: `1px solid ${theme.line}`, paddingTop: 4 }}
      >
        <span>
          {deck.classification}
          {deck.boardLabel ? ` · ${deck.boardLabel}` : ''}
          {deck.revision ? ` · Rev ${deck.revision}` : ''}
        </span>
        <span>
          {index + 1} / {deck.slides.length}
        </span>
      </footer>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Panel                                                               */
/* ------------------------------------------------------------------ */

export function PresentationPanel({ boardName, boardKey, input, getViewer, onToast }: PresentationPanelProps) {
  recordRender('PresentationPanel');
  // Options are keyed by board so a board switch can never persist the
  // previous board's options under the new board's key.
  const [persisted, setPersisted] = useState<{ key: string } & PersistedOptions>(() => ({
    key: boardKey,
    ...loadPersisted(boardKey, boardName),
  }));
  const [deck, setDeck] = useState<Deck | null>(null);
  const [selected, setSelected] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [stale, setStale] = useState(false);
  const [deckHasCaptures, setDeckHasCaptures] = useState(false);
  const dataRef = useRef<PresentationData | null>(null);
  const generateSeqRef = useRef(0);
  const captureAbortRef = useRef<AbortController | null>(null);
  const autoGeneratedForRef = useRef<string | null>(null);

  // Board changed: reload that board's persisted options and drop the deck
  // (render-phase state adjustment, per React docs for derived resets).
  if (persisted.key !== boardKey) {
    setPersisted({ key: boardKey, ...loadPersisted(boardKey, boardName) });
    setDeck(null);
    setDeckHasCaptures(false);
    setSelected(0);
    setStale(false);
    setBusy(null);
    dataRef.current = null;
  }
  const { options, includeCaptures } = persisted;

  // Abort any in-flight capture and bump sequence on board switch or unmount.
  useEffect(() => {
    autoGeneratedForRef.current = null;
    return () => {
      generateSeqRef.current += 1;
      captureAbortRef.current?.abort();
      captureAbortRef.current = null;
    };
  }, [boardKey]);

  // Persist options per board (title/date refreshed at generate time).
  useEffect(() => {
    if (!persisted.key || persisted.key !== boardKey || !isValidBoardKey(persisted.key)) return;
    const res = writeBoardStorageJson('presentation', persisted.key, {
      options: persisted.options,
      includeCaptures: persisted.includeCaptures,
    } satisfies PersistedOptions);
    if (!res.ok && res.quotaExceeded) {
      onToast?.('Browser storage quota reached — presentation options could not be saved.');
    }
  }, [boardKey, onToast, persisted]);

  const patchOptions = useCallback((patch: Partial<PresentationOptions>) => {
    setPersisted((prev) => ({ ...prev, options: { ...prev.options, ...patch } }));
    setStale(true);
  }, []);
  const setIncludeCaptures = useCallback((on: boolean) => {
    setPersisted((prev) => ({ ...prev, includeCaptures: on }));
    setStale(true);
  }, []);

  const effectiveSections = useMemo(
    () => options.includedSections ?? AUDIENCE_PRESETS[options.audience].sections,
    [options.audience, options.includedSections],
  );

  const generate = useCallback(
    async (withCaptures: boolean): Promise<Deck | null> => {
      if (!input || !boardName) return null;
      captureAbortRef.current?.abort();
      const abort = new AbortController();
      captureAbortRef.current = abort;
      const seq = ++generateSeqRef.current;
      setBusy('Building presentation data…');
      try {
        await tick(); // let the busy label paint before the synchronous build
        if (generateSeqRef.current !== seq) return null;
        const builtData = buildPresentationData(input);
        const deckOptions = {
          ...options,
          title: options.title.trim() || defaultOptions(boardName).title,
          dateIso: new Date().toISOString(),
        };
        const previewDeck = buildDeck(builtData, deckOptions, {});
        dataRef.current = builtData;
        setDeckHasCaptures(false);
        setDeck(previewDeck);
        setSelected((prev) => Math.min(prev, Math.max(0, previewDeck.slides.length - 1)));
        setStale(false);

        const r = options.redaction;
        const anyRedaction = Boolean(r.boardName || r.netNames || r.partNumbers || r.refDes);
        let images: Record<string, string> = {};
        if (withCaptures && anyRedaction) {
          onToast?.('3D captures blocked while redaction is enabled (pixels may contain silkscreen/labels).');
        } else if (withCaptures) {
          const viewer = getViewer();
          if (viewer?.loaded) {
            setBusy('Capturing 3D views…');
            images = await captureBoardViews(viewer, viewer.getBoardBounds(), {
              // Deck views are clean standard board shots (hero/iso/exploded),
              // not a WYSIWYG route snapshot: exclude scene route/copper
              // overlays, but accessories are physical hardware and belong
              // in the deck.
              includeOverlays: false,
              includeAccessories: true,
              background: DECK_THEMES[options.theme].bg,
              signal: abort.signal,
              onProgress: (view, done, total) => {
                if (generateSeqRef.current === seq) setBusy(`Capturing 3D views… ${view} (${done}/${total})`);
              },
            });
            if (generateSeqRef.current !== seq || abort.signal.aborted) return null;
            if (Object.keys(images).length === 0) {
              onToast?.('3D capture unavailable — deck generated with placeholders for 3D views.');
            }
          } else {
            onToast?.('3D viewer not ready — deck generated without 3D captures.');
          }
        }
        if (generateSeqRef.current !== seq) return null; // superseded / board changed
        if (Object.keys(images).length > 0) {
          const capturedDeck = buildDeck(builtData, deckOptions, images);
          setDeckHasCaptures(true);
          setDeck(capturedDeck);
          setSelected((prev) => Math.min(prev, Math.max(0, capturedDeck.slides.length - 1)));
          return capturedDeck;
        }
        return previewDeck;
      } catch (err) {
        if (generateSeqRef.current === seq) {
          onToast?.(`Presentation generation failed: ${err instanceof Error ? err.message : String(err)}`);
        }
        return null;
      } finally {
        if (captureAbortRef.current === abort) captureAbortRef.current = null;
        if (generateSeqRef.current === seq) setBusy(null);
      }
    },
    [boardName, getViewer, input, onToast, options],
  );

  // Auto-generate WITH captures (when enabled) so preview/export show real
  // board shots, not placeholders.
  useEffect(() => {
    if (!input || !boardName || deck || busy) return;
    if (autoGeneratedForRef.current === boardKey) return;
    autoGeneratedForRef.current = boardKey;
    void generate(includeCaptures);
  }, [boardKey, boardName, busy, deck, generate, includeCaptures, input]);

  const exportDeck = useCallback(
    async (kind: ExportKind) => {
      const spec = EXPORT_BUTTONS.find((b) => b.kind === kind);
      if (!spec) return;
      setExporting(true);
      setBusy(`Preparing ${spec.label} export…`);
      const sourceSha256 = input?.boardSha256 || null;
      try {
        // Regenerate when options changed (or no deck yet) so the file
        // always matches the controls, honouring the capture toggle.
        const current = !deck || stale || (includeCaptures && !deckHasCaptures)
          ? await generate(includeCaptures) : deck;
        if (!current) return;
        setBusy(`Rendering ${spec.label}…`);
        await tick();
        let renderDeck = current;
        if (kind === 'pptx' || kind === 'pdf') {
          // Binary formats embed rasterized SVGs; clone images so preview deck stays clean.
          renderDeck = { ...current, images: { ...current.images } };
          await rasterizeDeckSvgs(renderDeck, {
            onProgress: (done, total) => setBusy(`Rasterizing visuals… ${done}/${total}`),
          });
          setBusy(`Rendering ${spec.label}…`);
          await tick();
        }
        const isRedacted = Object.values(current.redaction).some(Boolean);
        const policy = { redacted: isRedacted, classification: current.classification };
        const filename = presentationFileName(current, spec.ext);
        switch (kind) {
          case 'pptx': {
            const bytes = deckToPptx(renderDeck).slice();
            downloadBlobFile(new Blob([bytes], { type: spec.mime }), filename, { policy, format: 'pptx', rawBytes: bytes, sourceSha256 });
            break;
          }
          case 'pdf': {
            const bytes = deckToPdf(renderDeck).slice();
            downloadBlobFile(new Blob([bytes], { type: spec.mime }), filename, { policy, format: 'pdf', rawBytes: bytes, sourceSha256 });
            break;
          }
          case 'html':
            downloadTextFile(deckToHtml(current), filename, spec.mime, { policy, format: 'html', sourceSha256 });
            break;
          case 'md':
            downloadTextFile(deckToMarkdown(current), filename, spec.mime, { policy, format: 'md', sourceSha256 });
            break;
          case 'json':
            downloadTextFile(
              deckAppendixJson(
                current,
                isRedacted
                  ? { redacted: true, note: 'Raw unredacted board data omitted because redaction is enabled.' }
                  : dataRef.current
                    ? {
                        ...dataRef.current,
                        layerArtwork: Object.fromEntries(
                          Object.entries(dataRef.current.layerArtwork).map(([k, v]) => [k, { svgChars: v.length }]),
                        ),
                        densitySvg: { svgChars: dataRef.current.densitySvg.length },
                        outlineSvg: { svgChars: dataRef.current.outlineSvg.length },
                        stackupSvg: { svgChars: dataRef.current.stackupSvg.length },
                        graphSvg: { svgChars: dataRef.current.graphSvg.length },
                      }
                    : undefined,
              ),
              filename,
              spec.mime,
              { policy, format: 'json', sourceSha256 },
            );
            break;
          case 'csv':
            downloadTextFile(deckTablesCsv(current), filename, spec.mime, { policy, format: 'csv', sourceSha256 });
            break;
        }
        onToast?.(`Exported ${filename} (${current.slides.length} slides).`);
      } catch (err) {
        onToast?.(`${spec.label} export failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(null);
        setExporting(false);
      }
    },
    [deck, deckHasCaptures, generate, includeCaptures, input, onToast, stale],
  );

  const slide = deck?.slides[Math.min(selected, Math.max(0, deck.slides.length - 1))] ?? null;
  const slideCountLabel = deck
    ? `${deck.slides.length} slide${deck.slides.length === 1 ? '' : 's'}${stale ? ' · options changed, refresh to update' : ''}`
    : `~${effectiveSections.length}+ slides across ${effectiveSections.length} sections`;

  if (!boardName || !input) {
    return (
      <div id="presentationPanel" data-testid="presentation-panel" className="p-4 text-xs text-slate-400">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Presentation className="h-4 w-4 text-cyan-300" aria-hidden />
          Engineering presentation
        </div>
        Load an IPC-2581 board to generate a design-review / supplier / executive deck — stackup,
        layer gallery, component census and extremes, connectivity, readiness and risks — exported
        as PPTX, PDF, HTML, Markdown, JSON or CSV.
      </div>
    );
  }

  return (
    <div
      id="presentationPanel"
      data-testid="presentation-panel"
      className="flex h-full flex-col overflow-y-auto p-3 text-xs text-slate-200"
    >
      <div className="mb-1 flex items-center gap-2">
        <Presentation className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden />
        <h2 className="text-sm font-semibold text-slate-100">Engineering presentation</h2>
      </div>
      <p className="mb-3 text-[11px] leading-snug text-slate-400">
        Full-board deck from the loaded IPC-2581 data: stackup, every layer, census, extremes,
        connectivity, readiness. Values carry provenance; absent data reads “not in file”.
      </p>

      {/* Audience + theme */}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="presentationAudience" className={labelCls}>
            Audience preset
          </label>
          <select
            id="presentationAudience"
            aria-label="Audience preset"
            className={inputCls}
            value={options.audience}
            onChange={(e) =>
              patchOptions({ audience: e.target.value as AudiencePreset, includedSections: null })
            }
          >
            {AUDIENCE_IDS.map((id) => (
              <option key={id} value={id}>
                {AUDIENCE_PRESETS[id].label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="presentationTheme" className={labelCls}>
            Theme
          </label>
          <select
            id="presentationTheme"
            aria-label="Deck theme"
            className={inputCls}
            value={options.theme}
            onChange={(e) => patchOptions({ theme: e.target.value as DeckThemeId })}
          >
            {THEME_IDS.map((id) => (
              <option key={id} value={id}>
                {DECK_THEMES[id].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Generate (Quick 1-Click Deck) */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          id="presentationGenerateBtn"
          className="inline-flex items-center gap-1 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={Boolean(busy) || exporting || effectiveSections.length === 0}
          onClick={() => void generate(includeCaptures)}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden />
          {deck ? 'Refresh preview' : 'Generate preview'}
        </button>
        <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-300">
          <input
            type="checkbox"
            id="presentationCaptureToggle"
            aria-label="Include 3D captures"
            checked={includeCaptures}
            onChange={(e) => setIncludeCaptures(e.target.checked)}
            className="accent-cyan-400"
          />
          Include 3D captures
        </label>
        <span
          id="presentationSlideCount"
          data-testid="presentation-slide-count"
          data-slide-count={deck?.slides.length ?? ''}
          className="text-[11px] text-slate-400"
          role="status"
        >
          {slideCountLabel}
        </span>
      </div>
      {busy && (
        <div className="mb-2 text-[11px] text-cyan-300" role="status" aria-live="polite">
          {busy}
        </div>
      )}
      {effectiveSections.length === 0 && (
        <div className="mb-2 text-[11px] text-amber-300" role="note">
          No sections selected — pick at least one to generate a deck.
        </div>
      )}

      {/* Customize Metadata, Redaction & Slides */}
      <details
        id="presentationCustomizeDetails"
        className="mb-3 rounded border border-slate-800 bg-slate-900/70 p-2"
      >
        <summary className="cursor-pointer text-[11px] font-semibold text-slate-200">
          Customize Metadata, Redaction &amp; Slides ({effectiveSections.length}/{SECTION_IDS.length} sections)
        </summary>
        <div className="mt-2.5 space-y-3 border-t border-slate-800 pt-2.5">
          {/* Title block fields */}
          <div className="space-y-2">
            <div>
              <label htmlFor="presentationTitle" className={labelCls}>
                Title
              </label>
              <input
                id="presentationTitle"
                className={inputCls}
                value={options.title}
                onChange={(e) => patchOptions({ title: e.target.value })}
                placeholder={defaultOptions(boardName).title}
              />
            </div>
            <div>
              <label htmlFor="presentationSubtitle" className={labelCls}>
                Subtitle
              </label>
              <input
                id="presentationSubtitle"
                className={inputCls}
                value={options.subtitle}
                onChange={(e) => patchOptions({ subtitle: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="presentationAuthor" className={labelCls}>
                  Author
                </label>
                <input
                  id="presentationAuthor"
                  className={inputCls}
                  value={options.author}
                  onChange={(e) => patchOptions({ author: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="presentationClassification" className={labelCls}>
                  Classification
                </label>
                <input
                  id="presentationClassification"
                  className={inputCls}
                  value={options.classification}
                  onChange={(e) => patchOptions({ classification: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="presentationRevision" className={labelCls}>
                  Revision
                </label>
                <input
                  id="presentationRevision"
                  className={inputCls}
                  value={options.revision}
                  onChange={(e) => patchOptions({ revision: e.target.value })}
                  placeholder="A"
                />
              </div>
            </div>
          </div>

          {/* Redaction */}
          <fieldset>
            <legend className={sectionTitleCls}>Redact</legend>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {REDACTION_FIELDS.map(({ key, label }) => (
                <label key={key} className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    aria-label={`Redact ${label.toLowerCase()}`}
                    checked={options.redaction[key]}
                    onChange={(e) =>
                      patchOptions({ redaction: { ...options.redaction, [key]: e.target.checked } })
                    }
                    className="accent-cyan-400"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          {/* Sections */}
          <fieldset>
            <legend className={sectionTitleCls}>
              Sections{' '}
              <span className="normal-case text-slate-500">
                ({effectiveSections.length}/{SECTION_IDS.length}
                {options.includedSections === null ? ', preset default' : ''})
              </span>
            </legend>
            <div className="mb-1 mt-1 flex gap-1">
              <button
                type="button"
                className={btnCls}
                onClick={() => patchOptions({ includedSections: [...SECTION_IDS] })}
              >
                Select all
              </button>
              <button type="button" className={btnCls} onClick={() => patchOptions({ includedSections: [] })}>
                Select none
              </button>
              <button
                type="button"
                className={btnCls}
                onClick={() => patchOptions({ includedSections: null })}
                disabled={options.includedSections === null}
              >
                Preset default
              </button>
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
              {SECTION_IDS.map((id) => {
                const checked = effectiveSections.includes(id);
                return (
                  <label
                    key={id}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-300"
                  >
                    <input
                      type="checkbox"
                      aria-label={`Include section ${SECTION_LABELS[id] ?? id}`}
                      data-presentation-section={id}
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? SECTION_IDS.filter((s) => s === id || effectiveSections.includes(s))
                          : effectiveSections.filter((s) => s !== id);
                        patchOptions({ includedSections: next });
                      }}
                      className="accent-cyan-400"
                    />
                    <span className="truncate">{SECTION_LABELS[id] ?? id}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>
      </details>

      {/* Preview */}
      {deck && slide ? (
        <section aria-label="Slide preview" className="mb-3">
          <div
            tabIndex={0}
            role="group"
            aria-label={`Slide preview. Use left and right arrow keys to change slides. Slide ${selected + 1} of ${deck.slides.length}: ${slide.title}`}
            className="rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                setSelected((s) => Math.max(0, s - 1));
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                setSelected((s) => Math.min(deck.slides.length - 1, s + 1));
              }
            }}
          >
            <SlideView slide={slide} deck={deck} index={selected} />
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2">
            <button
              type="button"
              className={btnCls}
              aria-label="Previous slide"
              disabled={selected <= 0}
              onClick={() => setSelected((s) => Math.max(0, s - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden /> Prev
            </button>
            <span className="min-w-0 truncate text-[11px] text-slate-400" aria-live="polite">
              {selected + 1} / {deck.slides.length} · {SECTION_LABELS[slide.section] ?? slide.section}
            </span>
            <button
              type="button"
              className={btnCls}
              aria-label="Next slide"
              disabled={selected >= deck.slides.length - 1}
              onClick={() => setSelected((s) => Math.min(deck.slides.length - 1, s + 1))}
            >
              Next <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>

          {/* Thumbnail strip */}
          <div
            className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1"
            role="listbox"
            aria-label="Slides"
          >
            {deck.slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="option"
                aria-selected={i === selected}
                aria-label={`Slide ${i + 1}: ${s.title}`}
                data-presentation-thumb={s.id}
                onClick={() => setSelected(i)}
                className={`w-20 shrink-0 rounded border px-1.5 py-1 text-left transition-colors ${
                  i === selected
                    ? 'border-cyan-400 bg-slate-800'
                    : 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                }`}
              >
                <span className="block truncate text-[8px] font-semibold uppercase tracking-wide text-cyan-300">
                  {i + 1} · {SECTION_LABELS[s.section] ?? s.section}
                </span>
                <span className="block truncate text-[10px] font-medium text-slate-200" title={s.title}>
                  {s.title}
                </span>
              </button>
            ))}
          </div>

          {/* Speaker notes */}
          <button
            type="button"
            className={`${btnCls} mt-1`}
            aria-expanded={showNotes}
            onClick={() => setShowNotes((v) => !v)}
          >
            <StickyNote className="h-3.5 w-3.5" aria-hidden />
            {showNotes ? 'Hide speaker notes' : 'Show speaker notes'}
          </button>
          {showNotes && (
            <div
              data-testid="presentation-notes"
              className="mt-1.5 whitespace-pre-wrap rounded border border-slate-700 bg-slate-900 p-2 text-[11px] leading-snug text-slate-300"
            >
              {slide.notes || 'No speaker notes for this slide.'}
            </div>
          )}
        </section>
      ) : (
        !busy && (
          <div className="mb-3 rounded border border-dashed border-slate-700 p-3 text-center text-[11px] text-slate-400">
            <FileBarChart className="mx-auto mb-1 h-5 w-5 text-slate-500" aria-hidden />
            Generate a preview to inspect slides before exporting.
          </div>
        )
      )}

      {/* Export */}
      <section aria-label="Export presentation">
        <h3 className={sectionTitleCls}>Export</h3>
        <div className="mt-1 grid grid-cols-3 gap-1.5">
          {EXPORT_BUTTONS.map(({ kind, label }) => (
            <button
              key={kind}
              type="button"
              data-presentation-export={kind}
              aria-label={`Export presentation as ${label}`}
              className={btnCls}
              disabled={Boolean(busy) || exporting || effectiveSections.length === 0}
              onClick={() => void exportDeck(kind)}
            >
              <Download className="h-3 w-3" aria-hidden />
              {label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
          Exports regenerate first if options changed. PPTX/PDF/HTML embed rasterized visuals
          {includeCaptures ? ' and the 3D captures' : ''}; JSON carries the full appendix data and
          provenance trail.
        </p>
      </section>
    </div>
  );
}
