import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pdfjsLib, type PDFDocumentProxy, type RenderTask } from '../utils/pdfSetup';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  EyeOff,
  Maximize,
  Minimize2,
  Palette,
  RotateCw,
  ScanText,
  Search,
  SquareDashedMousePointer,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCrossProbeStore } from '../store/useCrossProbeStore';
import type { PdfMatch } from '../types/ecad';
import { runRasterPageOcr } from '../utils/ocrFallback';

interface DrawingViewerProps {
  docType: 'schematic' | 'pba';
  title: string;
}

export const DrawingViewer: React.FC<DrawingViewerProps> = ({ docType, title }) => {
  const pdfBytes = useCrossProbeStore((s) => (docType === 'schematic' ? s.schematicPdfBytes : s.pbaPdfBytes));
  const index = useCrossProbeStore((s) => (docType === 'schematic' ? s.schematicIndex : s.pbaIndex));
  const fileName = useCrossProbeStore((s) => (docType === 'schematic' ? s.schematicFileName : s.pbaFileName));
  const bomRows = useCrossProbeStore((s) => s.bomRows);
  const selectedBomRowId = useCrossProbeStore((s) => s.selectedBomRowId);
  const activeRefDes = useCrossProbeStore((s) => s.activeRefDes);
  const activeSubUnit = useCrossProbeStore((s) => s.activeSubUnit);
  const hoveredRefDes = useCrossProbeStore((s) => s.hoveredRefDes);
  const pbaProbeMode = useCrossProbeStore((s) => s.pbaProbeMode);
  const excludeTitleBlock = useCrossProbeStore((s) => s.excludeTitleBlock);
  const customZones = useCrossProbeStore((s) => s.customExclusionZones[docType]);
  const highlightSamePart = useCrossProbeStore((s) => s.highlightSamePart);
  const colorByFamily = useCrossProbeStore((s) => s.colorByFamily);
  const ecoDiff = useCrossProbeStore((s) => s.ecoDiff);
  const ecoOverlayEnabled = useCrossProbeStore((s) => s.ecoOverlayEnabled);
  const focusedOrphan = useCrossProbeStore((s) => s.focusedOrphan);
  const activeNet = useCrossProbeStore((s) => s.activeNet);
  const comparePdfBytes = useCrossProbeStore((s) => s.comparePdfBytes[docType]);
  const visualDiffMode = useCrossProbeStore((s) => s.visualDiffMode[docType]);
  const tracePath = useCrossProbeStore((s) => s.tracePath);
  const schematicDnpInput = useCrossProbeStore((s) => s.schematicDnpInput);
  const showDnpOverlay = useCrossProbeStore((s) => s.showDnpOverlay);
  const activeMatchIndex = useCrossProbeStore((s) =>
    docType === 'schematic' ? s.activeSchematicMatchIndex : s.activePbaMatchIndex
  );

  const selectRefDes = useCrossProbeStore((s) => s.selectRefDes);
  const setHoveredRefDes = useCrossProbeStore((s) => s.setHoveredRefDes);
  const stepMatch = useCrossProbeStore((s) => s.stepMatch);
  const setPbaProbeMode = useCrossProbeStore((s) => s.setPbaProbeMode);
  const setExcludeTitleBlock = useCrossProbeStore((s) => s.setExcludeTitleBlock);
  const setHighlightSamePart = useCrossProbeStore((s) => s.setHighlightSamePart);
  const setColorByFamily = useCrossProbeStore((s) => s.setColorByFamily);
  const addCustomExclusionZone = useCrossProbeStore((s) => s.addCustomExclusionZone);
  const clearCustomExclusionZones = useCrossProbeStore((s) => s.clearCustomExclusionZones);
  const setActiveNet = useCrossProbeStore((s) => s.setActiveNet);
  const loadComparePdf = useCrossProbeStore((s) => s.loadComparePdf);
  const loadDemoComparePdf = useCrossProbeStore((s) => s.loadDemoComparePdf);
  const setVisualDiffMode = useCrossProbeStore((s) => s.setVisualDiffMode);
  const clearComparePdf = useCrossProbeStore((s) => s.clearComparePdf);
  const computeDnpAudit = useCrossProbeStore((s) => s.computeDnpAudit);
  const mergeOcrMatches = useCrossProbeStore((s) => s.mergeOcrMatches);
  const setStatusMessage = useCrossProbeStore((s) => s.setStatusMessage);
  const focusOrphan = useCrossProbeStore((s) => s.focusOrphan);

  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const compareCanvasRef = useRef<HTMLCanvasElement>(null);
  const compareInputRef = useRef<HTMLInputElement>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const comparePdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const compareRenderTaskRef = useRef<RenderTask | null>(null);
  const [blinkShowCompare, setBlinkShowCompare] = useState(true);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState({ width: 1100, height: 760 });
  const [unrotatedSize, setUnrotatedSize] = useState({ width: 1100, height: 760 });
  const pageRenderCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const [zoom, setZoom] = useState(0.85);
  const [pan, setPan] = useState({ x: 24, y: 20 });
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [isDragging, setIsDragging] = useState(false);
  const dragOriginRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const [pageJumpBadge, setPageJumpBadge] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{ match: PdfMatch; clientX: number; clientY: number } | null>(null);
  const [maskDrawMode, setMaskDrawMode] = useState(false);
  const [maskDraft, setMaskDraft] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [overlayFilter, setOverlayFilter] = useState<'focused' | 'refdes' | 'all'>('focused');
  const [searchQuery, setSearchQuery] = useState('');
  const [exactMatch, setExactMatch] = useState(false);
  const [searchHitIdx, setSearchHitIdx] = useState(0);

  const bomById = useMemo(() => {
    const map = new Map(bomRows.map((r) => [r.id, r]));
    return map;
  }, [bomRows]);

  // Active matches for the currently selected component/gate
  const activeMatches = useMemo<PdfMatch[]>(() => {
    if (!index || !activeRefDes) return [];
    if (docType === 'pba' && pbaProbeMode === 'findNumber' && selectedBomRowId) {
      const row = bomById.get(selectedBomRowId);
      if (row?.findNumber) {
        const fnMatches = index.byFindNumber[row.findNumber.toUpperCase()] || [];
        if (fnMatches.length > 0) return fnMatches;
      }
    }
    if (docType === 'schematic' && activeSubUnit && index.byToken[activeSubUnit]?.length) {
      return index.byToken[activeSubUnit];
    }
    return index.byParentRefDes[activeRefDes] || [];
  }, [index, activeRefDes, activeSubUnit, docType, pbaProbeMode, selectedBomRowId, bomById]);

  const focusedMatch = activeMatches.length
    ? activeMatches[Math.min(activeMatchIndex, activeMatches.length - 1)]
    : null;

  const fitPage = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const effW = rotation % 180 === 0 ? pageSize.width : pageSize.height;
    const effH = rotation % 180 === 0 ? pageSize.height : pageSize.width;
    const scale = Math.min((rect.width - 36) / effW, (rect.height - 36) / effH);
    const clamped = Math.max(0.2, Math.min(3, scale));
    setZoom(clamped);
    setPan({
      x: Math.max(12, (rect.width - effW * clamped) / 2),
      y: Math.max(12, (rect.height - effH * clamped) / 2),
    });
  }, [pageSize.width, pageSize.height, rotation]);

  const fitWidth = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const effW = rotation % 180 === 0 ? pageSize.width : pageSize.height;
    const clamped = Math.max(0.2, Math.min(4, (rect.width - 36) / effW));
    setZoom(clamped);
    setPan({ x: 18, y: 18 });
  }, [pageSize.width, pageSize.height, rotation]);

  // Load PDF document when bytes change
  useEffect(() => {
    let cancelled = false;
    if (!pdfBytes) {
      if (pdfDocRef.current) {
        void pdfDocRef.current.destroy();
        pdfDocRef.current = null;
      }
      return;
    }
    const task = pdfjsLib.getDocument({ data: pdfBytes.slice(0), verbosity: 0 });
    void task.promise.then((doc) => {
      if (cancelled) {
        void doc.destroy();
        return;
      }
      if (pdfDocRef.current) {
        void pdfDocRef.current.destroy();
      }
      pdfDocRef.current = doc;
      setCurrentPage(1);
    });
    return () => {
      cancelled = true;
    };
  }, [pdfBytes]);

  // Render current page onto canvas (with 8-entry LRU page render cache)
  useEffect(() => {
    pageRenderCacheRef.current.clear();
  }, [pdfBytes]);

  useEffect(() => {
    let cancelled = false;
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || !pdfBytes) return;

    const safePage = Math.max(1, Math.min(currentPage, doc.numPages));
    void doc.getPage(safePage).then((page) => {
      if (cancelled) return;
      const unrotVp = page.getViewport({ scale: 1, rotation: 0 });
      setUnrotatedSize({ width: unrotVp.width, height: unrotVp.height });
      const baseVp = page.getViewport({ scale: 1, rotation });
      setPageSize({ width: baseVp.width, height: baseVp.height });

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const renderScale = Math.max(1.25, Math.min(zoom * dpr, 3));
      const cacheKey = `${safePage}:${rotation}:${renderScale.toFixed(2)}`;
      const cache = pageRenderCacheRef.current;
      const cachedCanvas = cache.get(cacheKey);
      if (cachedCanvas) {
        // Refresh LRU order
        cache.delete(cacheKey);
        cache.set(cacheKey, cachedCanvas);
        canvas.width = cachedCanvas.width;
        canvas.height = cachedCanvas.height;
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.drawImage(cachedCanvas, 0, 0);
        return;
      }

      const vp = page.getViewport({ scale: renderScale, rotation });
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
      const rt = page.render({ canvasContext: ctx, viewport: vp });
      renderTaskRef.current = rt;
      void rt.promise
        .then(() => {
          if (cancelled) return;
          const snap = document.createElement('canvas');
          snap.width = canvas.width;
          snap.height = canvas.height;
          const snapCtx = snap.getContext('2d');
          if (snapCtx) {
            snapCtx.drawImage(canvas, 0, 0);
            cache.set(cacheKey, snap);
            if (cache.size > 8) {
              const oldestKey = cache.keys().next().value;
              if (oldestKey !== undefined) cache.delete(oldestKey);
            }
          }
        })
        .catch(() => {
          // Ignore cancelled render task
        });
    });

    return () => {
      cancelled = true;
    };
  }, [pdfBytes, currentPage, rotation, zoom, index]);

  // Load & render Compare PDF for Visual Diff (Onion-Skin / Blink)
  useEffect(() => {
    let cancelled = false;
    if (!comparePdfBytes) {
      if (comparePdfDocRef.current) {
        void comparePdfDocRef.current.destroy();
        comparePdfDocRef.current = null;
      }
      return;
    }
    const task = pdfjsLib.getDocument({ data: comparePdfBytes.slice(0), verbosity: 0 });
    void task.promise.then((doc) => {
      if (cancelled) {
        void doc.destroy();
        return;
      }
      if (comparePdfDocRef.current) {
        void comparePdfDocRef.current.destroy();
      }
      comparePdfDocRef.current = doc;
      const cCanvas = compareCanvasRef.current;
      if (!cCanvas || visualDiffMode === 'off') return;
      const safePage = Math.max(1, Math.min(currentPage, doc.numPages));
      void doc.getPage(safePage).then((page) => {
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const renderScale = Math.max(1.25, Math.min(zoom * dpr, 3));
        const vp = page.getViewport({ scale: renderScale, rotation });
        cCanvas.width = Math.floor(vp.width);
        cCanvas.height = Math.floor(vp.height);
        const ctx = cCanvas.getContext('2d');
        if (!ctx) return;
        if (compareRenderTaskRef.current) compareRenderTaskRef.current.cancel();
        const rt = page.render({ canvasContext: ctx, viewport: vp });
        compareRenderTaskRef.current = rt;
        void rt.promise.catch(() => {});
      });
    });
    return () => {
      cancelled = true;
    };
  }, [comparePdfBytes, visualDiffMode, currentPage, rotation, zoom]);

  // Blink interval when visualDiffMode === 'blink'
  useEffect(() => {
    if (visualDiffMode !== 'blink' || !comparePdfBytes) return;
    const id = window.setInterval(() => setBlinkShowCompare((v) => !v), 650);
    return () => window.clearInterval(id);
  }, [visualDiffMode, comparePdfBytes]);

  // Initial fit-to-page when index arrives
  useEffect(() => {
    if (index) {
      const id = window.setTimeout(() => fitPage(), 60);
      return () => window.clearTimeout(id);
    }
  }, [index, fitPage]);

  const projectNormalizedPoint = useCallback(
    (nx: number, ny: number, rot: number, w: number, h: number) => {
      if (rot === 90) return { x: (1 - ny) * w, y: nx * h };
      if (rot === 180) return { x: (1 - nx) * w, y: (1 - ny) * h };
      if (rot === 270) return { x: ny * w, y: (1 - nx) * h };
      return { x: nx * w, y: ny * h };
    },
    []
  );

  const unprojectPagePoint = useCallback((px: number, py: number, rot: number) => {
    if (rot === 90) return { nx: py, ny: 1 - px };
    if (rot === 180) return { nx: 1 - px, ny: 1 - py };
    if (rot === 270) return { nx: 1 - py, ny: px };
    return { nx: px, ny: py };
  }, []);

  const svgRotationTransform = (rot: number, w: number, h: number): string | undefined => {
    if (rot === 90) return `translate(${w}, 0) rotate(90)`;
    if (rot === 180) return `translate(${w}, ${h}) rotate(180)`;
    if (rot === 270) return `translate(0, ${h}) rotate(270)`;
    return undefined;
  };

  // Auto-jump and center spotlight when focusedMatch changes
  useEffect(() => {
    if (!focusedMatch) return;
    if (focusedMatch.page !== currentPage) {
      setCurrentPage(focusedMatch.page);
      setPageJumpBadge(`Jumped to Sheet ${focusedMatch.page}`);
      const t = window.setTimeout(() => setPageJumpBadge(null), 1800);
      return () => window.clearTimeout(t);
    }

    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const targetZoom = Math.max(zoom, 1.15);
    const { x: cx, y: cy } = projectNormalizedPoint(
      focusedMatch.box.x + focusedMatch.box.w / 2,
      focusedMatch.box.y + focusedMatch.box.h / 2,
      rotation,
      pageSize.width,
      pageSize.height
    );
    setZoom(targetZoom);
    setPan({
      x: rect.width / 2 - cx * targetZoom,
      y: rect.height / 2 - cy * targetZoom,
    });
  }, [focusedMatch, currentPage, rotation, pageSize.width, pageSize.height, projectNormalizedPoint]);

  // Auto-jump and center spotlight when focusedOrphan targets this viewer
  useEffect(() => {
    if (!focusedOrphan || focusedOrphan.docType !== docType) return;
    if (focusedOrphan.page !== currentPage) {
      setCurrentPage(focusedOrphan.page);
      setPageJumpBadge(`Orphan ${focusedOrphan.token} (Sheet ${focusedOrphan.page})`);
      const t = window.setTimeout(() => setPageJumpBadge(null), 1800);
      return () => window.clearTimeout(t);
    }
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const targetZoom = Math.max(zoom, 1.25);
    const { x: cx, y: cy } = projectNormalizedPoint(
      focusedOrphan.box.x + focusedOrphan.box.w / 2,
      focusedOrphan.box.y + focusedOrphan.box.h / 2,
      rotation,
      pageSize.width,
      pageSize.height
    );
    setZoom(targetZoom);
    setPan({
      x: rect.width / 2 - cx * targetZoom,
      y: rect.height / 2 - cy * targetZoom,
    });
  }, [focusedOrphan, docType, currentPage, rotation, pageSize.width, pageSize.height, projectNormalizedPoint]);

  // Auto-jump to first occurrence of activeNet on Schematic
  useEffect(() => {
    if (docType !== 'schematic' || !activeNet || !index) return;
    const list = index.nets[activeNet] || [];
    if (!list.length) return;
    const first = list[0];
    if (first.page !== currentPage) {
      setCurrentPage(first.page);
      setPageJumpBadge(`Net ${activeNet} (Sheet ${first.page})`);
      const t = window.setTimeout(() => setPageJumpBadge(null), 1800);
      return () => window.clearTimeout(t);
    }
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const targetZoom = Math.max(zoom, 1.15);
    const { x: cx, y: cy } = projectNormalizedPoint(
      first.box.x + first.box.w / 2,
      first.box.y + first.box.h / 2,
      rotation,
      pageSize.width,
      pageSize.height
    );
    setZoom(targetZoom);
    setPan({
      x: rect.width / 2 - cx * targetZoom,
      y: rect.height / 2 - cy * targetZoom,
    });
  }, [activeNet, docType, index, currentPage, rotation, pageSize.width, pageSize.height, projectNormalizedPoint]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.14 : 0.88;
    const nextZoom = Math.max(0.2, Math.min(6, zoom * factor));
    const ratio = nextZoom / zoom;
    setPan({
      x: mx - (mx - pan.x) * ratio,
      y: my - (my - pan.y) * ratio,
    });
    setZoom(nextZoom);
  };

  const pageMatches = useMemo(() => {
    if (!index) return [];
    return index.matches.filter((m) => {
      if (m.page !== currentPage) return false;
      if (docType === 'pba' && pbaProbeMode === 'refdes' && overlayFilter !== 'all' && m.matchType === 'findNumber') {
        return false;
      }
      return true;
    });
  }, [index, currentPage, docType, pbaProbeMode, overlayFilter]);

  const netNames = useMemo(() => {
    if (docType !== 'schematic' || !index?.nets) return [];
    return Object.keys(index.nets).sort();
  }, [docType, index]);

  const pageNets = useMemo(() => {
    if (docType !== 'schematic' || !activeNet || !index?.nets[activeNet]) return [];
    return index.nets[activeNet].filter((n) => n.page === currentPage);
  }, [docType, activeNet, index, currentPage]);

  const dnpAudit = useMemo(
    () => computeDnpAudit(),
    [computeDnpAudit, bomRows, schematicDnpInput, index]
  );

  const dnpStatusByRef = useMemo(() => {
    const map = new Map<string, string>();
    dnpAudit.items.forEach((it) => map.set(it.refDes, it.status));
    return map;
  }, [dnpAudit]);

  const orphanDnpOnPage = useMemo(() => {
    if (!showDnpOverlay || !index?.orphanTokens?.length || dnpAudit.allDnpRefDesSet.size === 0) return [];
    return index.orphanTokens.filter((o) => {
      if (o.page !== currentPage) return false;
      const tok = o.token.toUpperCase();
      if (dnpAudit.allDnpRefDesSet.has(tok)) return true;
      const alpha = /^([A-Z]+\d+)[A-Z]$/.exec(tok);
      if (alpha && dnpAudit.allDnpRefDesSet.has(alpha[1])) return true;
      const dash = /^([A-Z]+\d+)-[A-Z0-9]+$/.exec(tok);
      if (dash && dnpAudit.allDnpRefDesSet.has(dash[1])) return true;
      return false;
    });
  }, [showDnpOverlay, index, currentPage, dnpAudit]);

  const textSearchHits = useMemo(() => {
    const q = searchQuery.trim();
    if (!q || !index?.rawRunsByPage) return [];
    const qUpper = q.toUpperCase();
    const escaped = qUpper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactRe = exactMatch ? new RegExp(`(?<![A-Z0-9_])${escaped}(?![A-Z0-9_])`) : null;
    const hits: Array<{ id: string; page: number; text: string; box: { x: number; y: number; w: number; h: number } }> = [];
    for (const [pStr, runs] of Object.entries(index.rawRunsByPage)) {
      const p = Number(pStr);
      runs.forEach((r, rIdx) => {
        const up = r.text.toUpperCase();
        const matched = exactRe ? exactRe.test(up) : up.includes(qUpper);
        if (matched) {
          hits.push({ id: `txt-p${p}-${rIdx}`, page: p, text: r.text, box: r.box });
        }
      });
    }
    return hits;
  }, [searchQuery, exactMatch, index]);

  useEffect(() => {
    setSearchHitIdx(0);
  }, [searchQuery, exactMatch, index]);

  const activeTextHit = textSearchHits.length
    ? textSearchHits[Math.min(searchHitIdx, textSearchHits.length - 1)]
    : null;

  useEffect(() => {
    if (!activeTextHit) return;
    if (activeTextHit.page !== currentPage) {
      setCurrentPage(activeTextHit.page);
      return;
    }
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const targetZoom = Math.max(zoom, 1.35);
    const { x: cx, y: cy } = projectNormalizedPoint(
      activeTextHit.box.x + activeTextHit.box.w / 2,
      activeTextHit.box.y + activeTextHit.box.h / 2,
      rotation,
      pageSize.width,
      pageSize.height
    );
    setZoom(targetZoom);
    setPan({
      x: rect.width / 2 - cx * targetZoom,
      y: rect.height / 2 - cy * targetZoom,
    });
  }, [activeTextHit, currentPage, rotation, pageSize.width, pageSize.height, projectNormalizedPoint]);

  const tracePoints = useMemo(() => {
    if (!index || !tracePath.length) return [];
    const pts: Array<{ refDes: string; seq: number; x: number; y: number }> = [];
    tracePath.forEach((rd, idx) => {
      const m = (index.byParentRefDes[rd] || []).find((x) => x.page === currentPage);
      if (m) {
        pts.push({
          refDes: rd,
          seq: idx + 1,
          x: (m.box.x + m.box.w / 2) * unrotatedSize.width,
          y: (m.box.y + m.box.h / 2) * unrotatedSize.height,
        });
      }
    });
    return pts;
  }, [index, tracePath, currentPage, unrotatedSize.width, unrotatedSize.height]);

  const familyColor = (refDes: string): string => {
    if (/^U\d/.test(refDes)) return '#a78bfa';
    if (/^R\d/.test(refDes)) return '#38bdf8';
    if (/^C\d/.test(refDes)) return '#34d399';
    if (/^(J|P)\d/.test(refDes)) return '#fbbf24';
    if (/^(Q|CR|D)\d/.test(refDes)) return '#fb7185';
    return '#10b981';
  };

  const toNormalizedPageCoord = (clientX: number, clientY: number) => {
    const vp = viewportRef.current;
    if (!vp) return { nx: 0, ny: 0 };
    const rect = vp.getBoundingClientRect();
    const px = (clientX - rect.left - pan.x) / (pageSize.width * zoom);
    const py = (clientY - rect.top - pan.y) / (pageSize.height * zoom);
    const { nx, ny } = unprojectPagePoint(px, py, rotation);
    return {
      nx: Math.max(0, Math.min(1, nx)),
      ny: Math.max(0, Math.min(1, ny)),
    };
  };

  const isRasterPage = Boolean(index?.rasterPages.includes(currentPage));

  const handleRunOcr = async () => {
    if (!fileName) return;
    const res = await runRasterPageOcr(`${docType}:${fileName}`, currentPage, canvasRef.current, bomRows);
    setStatusMessage(res.message);
    if (res.matches.length > 0) {
      mergeOcrMatches(docType, res.matches);
    }
  };

  return (
    <section className="flex flex-col h-full bg-slate-950 border border-slate-800/80 rounded-lg overflow-hidden min-w-0">
      {/* Viewer Header Bar */}
      <div className="px-2.5 py-1.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-slate-200">{title}</span>
          {fileName && (
            <span className="text-[11px] font-mono text-slate-400 truncate max-w-[180px]" title={fileName}>
              {fileName}
            </span>
          )}
          {docType === 'schematic' && netNames.length > 0 && (
            <select
              id="schematicNetSelect"
              value={activeNet || ''}
              onChange={(e) => setActiveNet(e.target.value || null)}
              className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-mono text-fuchsia-300"
              title="Probe Net / Power Rail across sheets"
            >
              <option value="">Nets ({netNames.length})</option>
              {netNames.map((n) => (
                <option key={n} value={n}>
                  {n} ({index?.nets[n]?.length || 0})
                </option>
              ))}
            </select>
          )}
          {docType === 'pba' && (
            <div className="flex items-center rounded bg-slate-950 p-0.5 border border-slate-800">
              <button
                type="button"
                onClick={() => setPbaProbeMode('refdes')}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                  pbaProbeMode === 'refdes' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400'
                }`}
              >
                RefDes
              </button>
              <button
                type="button"
                onClick={() => setPbaProbeMode('findNumber')}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                  pbaProbeMode === 'findNumber' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400'
                }`}
              >
                Find #
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          {index && index.pageCount > 1 && (
            <div className="flex items-center gap-1 mr-1 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="p-0.5 text-slate-300 disabled:opacity-30"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-[11px] text-slate-300">
                {currentPage}/{index.pageCount}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(index.pageCount, p + 1))}
                disabled={currentPage >= index.pageCount}
                className="p-0.5 text-slate-300 disabled:opacity-30"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.2, z * 0.85))}
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] text-slate-400 w-10 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(6, z * 1.15))}
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitPage}
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
            title="Fit Page"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitWidth}
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
            title="Fit Width"
          >
            <Maximize className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
            title="Rotate 90°"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setHighlightSamePart(!highlightSamePart)}
            className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${
              highlightSamePart
                ? 'bg-slate-800 text-emerald-300 border-emerald-500/40'
                : 'text-slate-400 border-transparent hover:bg-slate-800'
            }`}
            title="Highlight all instances sharing selected Part Number"
          >
            Same P/N
          </button>
          <button
            type="button"
            onClick={() => setColorByFamily(!colorByFamily)}
            className={`p-1 rounded border text-[10px] ${
              colorByFamily
                ? 'bg-slate-800 text-violet-300 border-violet-500/40'
                : 'text-slate-400 border-transparent hover:bg-slate-800'
            }`}
            title="Color-code hit-boxes by Component Family (U/R/C/J/Q)"
          >
            <Palette className="w-3.5 h-3.5" />
          </button>
          <div
            className="flex items-center rounded bg-slate-950 p-0.5 border border-slate-800 text-[10px] font-mono"
            title="Visual Overlay Filter: Clean (selected/DNP/ECO only), RefDes, or All indexed tokens"
          >
            {(
              [
                { id: 'focused', label: 'Clean' },
                { id: 'refdes', label: 'RefDes' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOverlayFilter(opt.id)}
                className={`px-1.5 py-0.5 rounded ${
                  overlayFilter === opt.id ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {/* Find Text on PDF */}
          <div className="flex items-center gap-0.5 rounded bg-slate-950 px-1.5 py-0.5 border border-slate-800">
            <Search className="w-3 h-3 text-slate-500 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find text..."
              disabled={!index?.rawRunsByPage}
              className="w-24 bg-transparent text-[11px] font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none"
            />
            {searchQuery && (
              <>
                <button
                  type="button"
                  onClick={() => setExactMatch((v) => !v)}
                  className={`px-1 rounded text-[9px] font-mono border ${
                    exactMatch
                      ? 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40'
                      : 'text-slate-500 border-transparent hover:text-slate-300'
                  }`}
                  title="Exact whole-token match"
                >
                  Exact
                </button>
                <span className="text-[10px] font-mono text-slate-400 px-1">
                  {textSearchHits.length ? `${searchHitIdx + 1}/${textSearchHits.length}` : '0'}
                </span>
                <button
                  type="button"
                  disabled={!textSearchHits.length}
                  onClick={() =>
                    setSearchHitIdx((i) => (i - 1 + textSearchHits.length) % textSearchHits.length)
                  }
                  className="p-0.5 text-slate-300 hover:text-cyan-300 disabled:opacity-30"
                  title="Previous text match"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={!textSearchHits.length}
                  onClick={() => setSearchHitIdx((i) => (i + 1) % textSearchHits.length)}
                  className="p-0.5 text-slate-300 hover:text-cyan-300 disabled:opacity-30"
                  title="Next text match"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-0.5 text-slate-500 hover:text-slate-300"
                  title="Clear text search"
                >
                  <X className="w-3 h-3" />
                </button>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMaskDrawMode((v) => !v)}
            className={`p-1 rounded border text-[10px] ${
              maskDrawMode
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                : 'text-slate-400 border-transparent hover:bg-slate-800'
            }`}
            title="Draw custom exclusion mask (drag rectangle on drawing)"
          >
            <SquareDashedMousePointer className="w-3.5 h-3.5" />
          </button>
          {customZones.length > 0 && (
            <button
              type="button"
              onClick={() => void clearCustomExclusionZones(docType)}
              className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] flex items-center gap-0.5"
              title="Clear custom exclusion masks"
            >
              <Trash2 className="w-3 h-3" />
              {customZones.length}
            </button>
          )}
          <button
            type="button"
            onClick={() => void setExcludeTitleBlock(!excludeTitleBlock)}
            className={`p-1 rounded border text-[10px] flex items-center gap-1 ${
              excludeTitleBlock
                ? 'bg-slate-800 text-cyan-300 border-cyan-500/40'
                : 'text-slate-400 border-transparent hover:bg-slate-800'
            }`}
            title="Exclude Title Block & Revision Table from indexing"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
          {/* Visual PDF Diff (Onion-Skin / Blink) */}
          <input
            ref={compareInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadComparePdf(docType, f);
              e.target.value = '';
            }}
          />
          {!comparePdfBytes ? (
            <button
              type="button"
              id={`diffBtn-${docType}`}
              disabled={!pdfBytes}
              onClick={() => {
                if (fileName?.includes('Telemetry_Controller')) void loadDemoComparePdf(docType);
                else compareInputRef.current?.click();
              }}
              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-300 border border-slate-700 text-[10px] font-mono"
              title="Overlay Rev B PDF for Onion-Skin / Blink Visual Diff"
            >
              Diff
            </button>
          ) : (
            <div className="flex items-center rounded bg-slate-950 p-0.5 border border-rose-500/40 text-[10px] font-mono">
              {(['off', 'onion', 'blink'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setVisualDiffMode(docType, m)}
                  className={`px-1 py-0.5 rounded capitalize ${
                    visualDiffMode === m ? 'bg-rose-500/25 text-rose-200' : 'text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
              <button
                type="button"
                onClick={() => clearComparePdf(docType)}
                className="px-1 text-slate-400 hover:text-rose-300"
                title="Clear Visual Diff"
              >
                ×
              </button>
            </div>
          )}
          {isRasterPage && (
            <button
              type="button"
              onClick={() => void handleRunOcr()}
              className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] flex items-center gap-1"
              title="Run Client-Side OCR on Raster Page"
            >
              <ScanText className="w-3 h-3" />
              OCR
            </button>
          )}
        </div>
      </div>

      {/* Canvas & Interactive SVG Hit-Box Viewport */}
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          if (maskDrawMode && rotation === 0) {
            const { nx, ny } = toNormalizedPageCoord(e.clientX, e.clientY);
            setMaskDraft({ x1: nx, y1: ny, x2: nx, y2: ny });
            return;
          }
          setIsDragging(true);
          dragOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
        }}
        onMouseMove={(e) => {
          if (maskDraft) {
            const { nx, ny } = toNormalizedPageCoord(e.clientX, e.clientY);
            setMaskDraft((prev) => (prev ? { ...prev, x2: nx, y2: ny } : null));
            return;
          }
          if (!isDragging) return;
          setPan({
            x: dragOriginRef.current.panX + (e.clientX - dragOriginRef.current.x),
            y: dragOriginRef.current.panY + (e.clientY - dragOriginRef.current.y),
          });
        }}
        onMouseUp={() => {
          if (maskDraft) {
            const x = Math.min(maskDraft.x1, maskDraft.x2);
            const y = Math.min(maskDraft.y1, maskDraft.y2);
            const w = Math.abs(maskDraft.x2 - maskDraft.x1);
            const h = Math.abs(maskDraft.y2 - maskDraft.y1);
            setMaskDraft(null);
            setMaskDrawMode(false);
            if (w > 0.02 && h > 0.02) {
              void addCustomExclusionZone(docType, {
                id: `mask-${Date.now()}`,
                label: 'Custom Mask',
                x,
                y,
                w,
                h,
              });
            }
            return;
          }
          setIsDragging(false);
        }}
        onMouseLeave={() => {
          setIsDragging(false);
          setMaskDraft(null);
          setHoverInfo(null);
        }}
        className={`relative flex-1 overflow-hidden bg-slate-950 ${
          maskDrawMode ? 'cursor-crosshair' : isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {!pdfBytes ? (
          <div className="h-full flex flex-col items-center justify-center text-xs text-slate-500 gap-2 p-4 text-center">
            <Crosshair className="w-7 h-7 text-slate-700" />
            <p>Drop a {title} PDF here or click &ldquo;Load Sample Package&rdquo; in the top bar.</p>
          </div>
        ) : (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px)`,
              width: pageSize.width * zoom,
              height: pageSize.height * zoom,
              transformOrigin: 'top left',
            }}
            className="relative shadow-2xl"
          >
            <canvas
              ref={canvasRef}
              style={{ width: pageSize.width * zoom, height: pageSize.height * zoom }}
              className="block bg-white rounded-xs"
            />
            {comparePdfBytes && visualDiffMode !== 'off' && (
              <canvas
                ref={compareCanvasRef}
                style={{
                  width: pageSize.width * zoom,
                  height: pageSize.height * zoom,
                  opacity: visualDiffMode === 'blink' ? (blinkShowCompare ? 0.92 : 0) : 0.48,
                  mixBlendMode: visualDiffMode === 'onion' ? 'multiply' : 'normal',
                  filter: visualDiffMode === 'onion' ? 'sepia(1) hue-rotate(-45deg) saturate(4)' : 'none',
                }}
                className="absolute inset-0 pointer-events-none rounded-xs transition-opacity duration-150"
              />
            )}

            {/* Transparent SVG Hit-Box & Spotlight Layer (supports 0°/90°/180°/270° rotation) */}
            <svg
              viewBox={`0 0 ${pageSize.width} ${pageSize.height}`}
              className="absolute inset-0 w-full h-full pointer-events-auto"
            >
              <defs>
                <pattern
                  id={`dnpHatch-${docType}`}
                  width="6"
                  height="6"
                  patternTransform="rotate(45 0 0)"
                  patternUnits="userSpaceOnUse"
                >
                  <line x1="0" y1="0" x2="0" y2="6" stroke="#94a3b8" strokeWidth="2.2" strokeOpacity="0.65" />
                </pattern>
              </defs>
              <g transform={svgRotationTransform(rotation, pageSize.width, pageSize.height)}>
                {pageMatches.map((m) => {
                  const rx = m.box.x * unrotatedSize.width - 3;
                  const ry = m.box.y * unrotatedSize.height - 3;
                  const rw = Math.max(14, m.box.w * unrotatedSize.width + 6);
                  const rh = Math.max(12, m.box.h * unrotatedSize.height + 6);
                  const isFocused = focusedMatch?.id === m.id;
                  const isSameParent = activeRefDes && m.parentRefDes === activeRefDes;
                  const isSameBomGroup =
                    highlightSamePart && selectedBomRowId && m.bomRowId === selectedBomRowId && !isSameParent;
                  const isHovered = hoveredRefDes === m.parentRefDes;
                  const ecoChange =
                    ecoOverlayEnabled && ecoDiff ? ecoDiff.changesByRefDes[m.parentRefDes] : undefined;
                  const dnpStatus = showDnpOverlay ? dnpStatusByRef.get(m.parentRefDes) : undefined;
                  const famStroke = colorByFamily ? familyColor(m.parentRefDes) : 'rgba(16, 185, 129, 0.35)';
                  const hasActiveVisual = Boolean(
                    isFocused || isSameParent || isSameBomGroup || isHovered || ecoChange || dnpStatus
                  );
                  const showAmbient = overlayFilter !== 'focused' || hasActiveVisual;

                  return (
                    <g key={m.id}>
                      {isFocused && (
                        <rect
                          x={rx - 6}
                          y={ry - 6}
                          width={rw + 12}
                          height={rh + 12}
                          rx={4}
                          fill="rgba(34, 211, 238, 0.16)"
                          stroke="#22d3ee"
                          strokeWidth={2.5}
                          className="animate-reticle"
                        />
                      )}
                      <rect
                        x={rx}
                        y={ry}
                        width={rw}
                        height={rh}
                        rx={2}
                        fill={
                          !showAmbient
                            ? 'transparent'
                            : dnpStatus
                            ? `url(#dnpHatch-${docType})`
                            : isFocused
                              ? 'rgba(34, 211, 238, 0.25)'
                              : isSameParent
                                ? 'rgba(251, 191, 36, 0.22)'
                                : isSameBomGroup
                                  ? 'rgba(16, 185, 129, 0.24)'
                                  : ecoChange?.status === 'added'
                                    ? 'rgba(16, 185, 129, 0.22)'
                                    : ecoChange?.status === 'pn-changed'
                                      ? 'rgba(245, 158, 11, 0.22)'
                                      : isHovered
                                        ? 'rgba(56, 189, 248, 0.2)'
                                        : 'rgba(16, 185, 129, 0.06)'
                        }
                        stroke={
                          !showAmbient
                            ? 'transparent'
                            : dnpStatus === 'bom-stuff-conflict'
                            ? '#fb7185'
                            : dnpStatus
                              ? '#94a3b8'
                              : isFocused
                                ? '#06b6d4'
                                : isSameParent
                                  ? '#f59e0b'
                                  : isSameBomGroup
                                    ? '#10b981'
                                    : ecoChange?.status === 'added'
                                      ? '#10b981'
                                      : ecoChange?.status === 'pn-changed'
                                        ? '#f59e0b'
                                        : isHovered
                                          ? '#38bdf8'
                                          : famStroke
                        }
                        strokeWidth={isFocused || isSameParent || isSameBomGroup || ecoChange || dnpStatus ? 1.8 : 0.9}
                        className="cursor-pointer transition-colors"
                        onMouseEnter={(e) => {
                          setHoveredRefDes(m.parentRefDes);
                          setHoverInfo({ match: m, clientX: e.clientX, clientY: e.clientY });
                        }}
                        onMouseLeave={() => {
                          setHoveredRefDes(null);
                          setHoverInfo(null);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          selectRefDes(m.parentRefDes, {
                            bomRowId: m.bomRowId,
                            subUnit: m.subUnit ?? null,
                          });
                        }}
                      />
                    </g>
                  );
                })}

                {/* Active Schematic Net Highlights */}
                {pageNets.map((nm, idx) => (
                  <rect
                    key={`net-${idx}`}
                    x={nm.box.x * unrotatedSize.width - 4}
                    y={nm.box.y * unrotatedSize.height - 4}
                    width={Math.max(18, nm.box.w * unrotatedSize.width + 8)}
                    height={Math.max(14, nm.box.h * unrotatedSize.height + 8)}
                    rx={3}
                    fill="rgba(217, 70, 239, 0.22)"
                    stroke="#e879f9"
                    strokeWidth={2.2}
                    className="animate-reticle"
                  />
                ))}

                {/* Omitted-from-BOM DNP Orphan Hatched Overlays */}
                {orphanDnpOnPage.map((o, idx) => (
                  <rect
                    key={`dnp-orp-${o.token}-${idx}`}
                    x={o.box.x * unrotatedSize.width - 3}
                    y={o.box.y * unrotatedSize.height - 3}
                    width={Math.max(14, o.box.w * unrotatedSize.width + 6)}
                    height={Math.max(12, o.box.h * unrotatedSize.height + 6)}
                    rx={2}
                    fill={`url(#dnpHatch-${docType})`}
                    stroke="#94a3b8"
                    strokeWidth={1.8}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      focusOrphan({ docType, token: o.token, page: o.page, box: o.box });
                    }}
                  />
                ))}

                {/* Full-Text PDF Search Highlights */}
                {textSearchHits
                  .filter((h) => h.page === currentPage)
                  .map((h) => {
                    const isActiveHit = activeTextHit?.id === h.id;
                    return (
                      <rect
                        key={h.id}
                        x={h.box.x * unrotatedSize.width - 4}
                        y={h.box.y * unrotatedSize.height - 4}
                        width={Math.max(16, h.box.w * unrotatedSize.width + 8)}
                        height={Math.max(14, h.box.h * unrotatedSize.height + 8)}
                        rx={3}
                        fill={isActiveHit ? 'rgba(232, 121, 249, 0.30)' : 'rgba(232, 121, 249, 0.14)'}
                        stroke="#e879f9"
                        strokeWidth={isActiveHit ? 2.6 : 1.5}
                        className={isActiveHit ? 'animate-reticle pointer-events-none' : 'pointer-events-none'}
                      />
                    );
                  })}

                {/* Signal-Path Trace Mode Polyline & Sequence Badges */}
                {tracePoints.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    points={tracePoints.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ')}
                    className="pointer-events-none"
                  />
                )}
                {tracePoints.map((pt) => (
                  <g key={`tr-${pt.seq}`} className="pointer-events-none">
                    <circle cx={pt.x} cy={pt.y - 12} r={8} fill="#0891b2" stroke="#cffafe" strokeWidth={1.2} />
                    <text
                      x={pt.x}
                      y={pt.y - 9}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={9}
                      fontWeight="bold"
                    >
                      {pt.seq}
                    </text>
                  </g>
                ))}

                {/* Focused Orphan Spotlight */}
                {focusedOrphan && focusedOrphan.docType === docType && focusedOrphan.page === currentPage && (
                  <rect
                    x={focusedOrphan.box.x * unrotatedSize.width - 6}
                    y={focusedOrphan.box.y * unrotatedSize.height - 6}
                    width={Math.max(20, focusedOrphan.box.w * unrotatedSize.width + 12)}
                    height={Math.max(16, focusedOrphan.box.h * unrotatedSize.height + 12)}
                    rx={4}
                    fill="rgba(244, 63, 94, 0.22)"
                    stroke="#fb7185"
                    strokeWidth={2.5}
                    className="animate-reticle"
                  />
                )}

                {/* Custom Exclusion Masks & Draft Box */}
                {customZones.map((z) => (
                  <rect
                    key={z.id}
                    x={z.x * unrotatedSize.width}
                    y={z.y * unrotatedSize.height}
                    width={z.w * unrotatedSize.width}
                    height={z.h * unrotatedSize.height}
                    fill="rgba(244, 63, 94, 0.08)"
                    stroke="rgba(244, 63, 94, 0.5)"
                    strokeDasharray="6 4"
                    strokeWidth={1.2}
                  />
                ))}
                {maskDraft && (
                  <rect
                    x={Math.min(maskDraft.x1, maskDraft.x2) * unrotatedSize.width}
                    y={Math.min(maskDraft.y1, maskDraft.y2) * unrotatedSize.height}
                    width={Math.abs(maskDraft.x2 - maskDraft.x1) * unrotatedSize.width}
                    height={Math.abs(maskDraft.y2 - maskDraft.y1) * unrotatedSize.height}
                    fill="rgba(251, 191, 36, 0.16)"
                    stroke="#f59e0b"
                    strokeDasharray="4 3"
                    strokeWidth={1.5}
                  />
                )}
              </g>
            </svg>
          </div>
        )}

        {/* Zoom Minimap (D-Size / E-Size Navigation Radar when zoomed in) */}
        {pdfBytes && zoom > 1.05 && viewportRef.current && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              const vp = viewportRef.current;
              if (!vp) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / rect.width;
              const ny = (e.clientY - rect.top) / rect.height;
              const vpRect = vp.getBoundingClientRect();
              setPan({
                x: vpRect.width / 2 - nx * pageSize.width * zoom,
                y: vpRect.height / 2 - ny * pageSize.height * zoom,
              });
            }}
            className="absolute bottom-3 right-3 w-28 h-20 bg-slate-900/90 border border-slate-700 rounded shadow-xl overflow-hidden cursor-pointer"
            title="Minimap — click to pan"
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
              {pageMatches.slice(0, 60).map((m) => (
                <circle
                  key={`mm-${m.id}`}
                  cx={(m.box.x + m.box.w / 2) * 100}
                  cy={(m.box.y + m.box.h / 2) * 100}
                  r={1.6}
                  fill={m.parentRefDes === activeRefDes ? '#22d3ee' : '#10b981'}
                />
              ))}
              {(() => {
                const vpRect = viewportRef.current!.getBoundingClientRect();
                const vx = (-pan.x / (pageSize.width * zoom)) * 100;
                const vy = (-pan.y / (pageSize.height * zoom)) * 100;
                const vw = (vpRect.width / (pageSize.width * zoom)) * 100;
                const vh = (vpRect.height / (pageSize.height * zoom)) * 100;
                return (
                  <rect
                    x={Math.max(0, vx)}
                    y={Math.max(0, vy)}
                    width={Math.min(100, vw)}
                    height={Math.min(100, vh)}
                    fill="rgba(34, 211, 238, 0.14)"
                    stroke="#22d3ee"
                    strokeWidth={1.8}
                  />
                );
              })()}
            </svg>
          </div>
        )}

        {/* Floating Multi-Instance Stepper */}
        {activeMatches.length > 1 && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-cyan-500/40 rounded-full px-3 py-1 flex items-center gap-2 text-xs shadow-xl">
            <span className="font-mono text-cyan-300 font-semibold">
              {activeSubUnit || activeRefDes}
            </span>
            <span className="text-slate-400">
              Match {Math.min(activeMatchIndex + 1, activeMatches.length)} of {activeMatches.length}
            </span>
            <button
              type="button"
              onClick={() => stepMatch(docType, -1)}
              className="p-0.5 rounded hover:bg-slate-800 text-slate-200"
              title="Previous instance ([)"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => stepMatch(docType, 1)}
              className="p-0.5 rounded hover:bg-slate-800 text-slate-200"
              title="Next instance (])"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Page Jump Toast */}
        {pageJumpBadge && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-cyan-500 text-slate-950 font-semibold text-xs px-3 py-1 rounded-full shadow-lg">
            {pageJumpBadge}
          </div>
        )}

        {/* Hover Tooltip */}
        {hoverInfo && (
          <div
            style={{ left: hoverInfo.clientX + 12, top: hoverInfo.clientY + 12 }}
            className="fixed z-40 pointer-events-none bg-slate-900/95 border border-slate-700 rounded-md px-2.5 py-1.5 text-[11px] shadow-xl max-w-xs"
          >
            {(() => {
              const row = hoverInfo.match.bomRowId ? bomById.get(hoverInfo.match.bomRowId) : null;
              return (
                <div className="space-y-0.5">
                  <div className="font-mono font-bold text-cyan-300">
                    {hoverInfo.match.token}
                    {row?.partNumber ? ` | ${row.partNumber}` : ''}
                  </div>
                  {row && (
                    <div className="text-slate-300 truncate">
                      {row.description} | Qty {row.quantity}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </section>
  );
};
