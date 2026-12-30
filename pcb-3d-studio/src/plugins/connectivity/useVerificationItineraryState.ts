/**
 * Verification Itinerary state, overlay, step player, row focus,
 * imports, and atomic export hook (Stages 2-3). Itinerary definition
 * is App-owned (scenario embed + survives panel unmount); evaluation
 * is query-time only against the panel graph.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConnectivityGraph } from './connectivity';
import {
  evaluateVerificationItinerary, itineraryLegFocusEndpoint,
  itineraryStopsFromActiveMods, itineraryStopsFromDiffRows,
  itineraryStopsFromRoute, type ItineraryLegResult,
} from './verificationItineraryEngine';
import {
  buildVerificationItineraryOverlay, type ItineraryViewMode,
} from './verificationItineraryOverlay';
import {
  exportVerificationItinerary, verificationItinerarySignature,
  type VerificationItineraryExportModel,
} from './verificationItineraryExport';
import { waitForOverlayPaint } from './whatIfDiffOverlay';
import type { WhatIfDiffRow } from './whatIfChangeDiff';
import type { RouteSnapshotCaptureResult } from './routeSnapshotExport';
import type {
  JumperDiagnostic, LiftedLeadPin, VirtualJumper,
} from '../rework/reworkJumperSync';
import type { ReworkMod } from '../rework/reworkData';
import {
  appendItineraryStops, createItineraryStop,
  emptyVerificationItinerary, itineraryStopsFromMod,
  nextItineraryStopId, type ItineraryStop,
  type VerificationItinerary,
} from '../rework/verificationItinerary';
import { resolveEndpoint } from './connectivityPaths';
import { getActiveExportContext } from '../../utils/exportGateway';
import { downloadBlobFile, downloadTextFile } from '../../utils/exportPipeline';
import { nextHighlightColor } from '../search/commandIndex';

export interface UseVerificationItineraryStateArgs {
  graph: ConnectivityGraph;
  boardName: string;
  boardKey?: string | null;
  effectiveBoardKey: string;
  scenarioName?: string | null;
  redact: boolean;
  itinerary: VerificationItinerary;
  onItineraryChange: (next: VerificationItinerary) => void;
  removedComponentIds?: ReadonlySet<string>;
  dnpSyncOn: boolean;
  jumperSyncOn: boolean;
  virtualJumpers?: readonly VirtualJumper[];
  liftedLeads?: readonly LiftedLeadPin[];
  jumperDiagnostics?: readonly JumperDiagnostic[];
  reworkMods?: readonly ReworkMod[];
  avoidRails: boolean;
  selectionId?: string | null;
  pathFrom: string;
  pathTo: string;
  diffRows: readonly WhatIfDiffRow[];
  onCaptureItineraryView?: (
    model: VerificationItineraryExportModel,
  ) => Promise<RouteSnapshotCaptureResult | null>;
  onClearHighlights?: () => void;
  onHighlightNet: (netId: string, netName: string, color: string) => void;
  onFocusElement: (id: string) => void;
  onSelectElement?: (id: string) => void;
  onSelectNetId: (netId: string) => void;
  onToast?: (msg: string) => void;
}

export function useVerificationItineraryState(
  args: UseVerificationItineraryStateArgs,
) {
  const {
    graph, boardName, boardKey, effectiveBoardKey, scenarioName,
    redact, itinerary, onItineraryChange, removedComponentIds,
    dnpSyncOn, jumperSyncOn, virtualJumpers, liftedLeads,
    jumperDiagnostics, reworkMods, avoidRails, selectionId,
    pathFrom, pathTo, diffRows, onCaptureItineraryView,
    onClearHighlights, onHighlightNet, onFocusElement,
    onSelectElement, onSelectNetId, onToast,
  } = args;

  const [viewMode, setViewMode] = useState<ItineraryViewMode>('diff');
  const [selectedLegIndex, setSelectedLegIndex] = useState<number | null>(null);
  const [overlayOn, setOverlayOn] = useState(true);
  const overlayOnRef = useRef(overlayOn);
  overlayOnRef.current = overlayOn;
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);
  const [playing, setPlaying] = useState(false);

  const result = useMemo(() => evaluateVerificationItinerary({
    graph,
    itinerary,
    removedComponentIds,
    virtualJumpers,
    liftedPins: liftedLeads,
    diagnostics: jumperDiagnostics,
    reworkMods,
    dnpSyncOn,
    jumperSyncOn,
    avoidPowerGround: avoidRails,
  }), [graph, itinerary, removedComponentIds, virtualJumpers,
    liftedLeads, jumperDiagnostics, reworkMods, dnpSyncOn,
    jumperSyncOn, avoidRails]);

  const overlay = useMemo(() => buildVerificationItineraryOverlay(
    graph, result, liftedLeads ?? [], {
      view: viewMode, selectedLegIndex,
    },
  ), [graph, result, liftedLeads, viewMode, selectedLegIndex]);

  // Board swap disposes selection/player/overlay state. The itinerary
  // definition itself is reset by App on board change.
  useEffect(() => {
    setSelectedLegIndex(null);
    setViewMode('diff');
    setOverlayOn(true);
    setPlaying(false);
  }, [effectiveBoardKey]);

  // Keep selection inside the evaluated leg range after edits.
  useEffect(() => {
    if (selectedLegIndex !== null
      && selectedLegIndex >= result.legs.length) {
      setSelectedLegIndex(result.legs.length > 0
        ? result.legs.length - 1 : null);
      setPlaying(false);
    }
  }, [result.legs.length, selectedLegIndex]);

  const focusLeg = useCallback((leg: ItineraryLegResult) => {
    const ep = itineraryLegFocusEndpoint(graph, leg);
    if (!ep) {
      onToast?.(`Leg ${leg.index + 1}: ${leg.fromLabel} → ${leg.toLabel}`
        + ` — ${leg.status}`);
      return;
    }
    if (ep.kind === 'net') {
      const n = graph.netById.get(ep.id);
      if (n) {
        onClearHighlights?.();
        onHighlightNet(n.id, n.name, nextHighlightColor([]));
        onFocusElement(n.id);
        onSelectNetId(n.id);
      }
    } else {
      const pin = ep.kind === 'pin' || ep.kind === 'lead'
        ? graph.pinById.get(ep.id) : undefined;
      if (pin?.netId) {
        const n = graph.netById.get(pin.netId);
        if (n) {
          onClearHighlights?.();
          onHighlightNet(n.id, n.name, nextHighlightColor([]));
        }
      }
      onFocusElement(ep.id);
      onSelectElement?.(ep.id);
    }
    onToast?.(`Leg ${leg.index + 1}: ${leg.fromLabel} → ${leg.toLabel}`
      + ` — ${leg.status} (expected ${leg.expected})`);
  }, [graph, onClearHighlights, onFocusElement, onHighlightNet,
    onSelectElement, onSelectNetId, onToast]);

  const selectLeg = useCallback((
    leg: ItineraryLegResult | null, focus = true,
  ) => {
    setSelectedLegIndex(leg?.index ?? null);
    if (!leg) { setPlaying(false); return; }
    setOverlayOn(true);
    if (focus) focusLeg(leg);
  }, [focusLeg]);

  const stepLeg = useCallback((delta: -1 | 1) => {
    if (result.legs.length === 0) return;
    const current = selectedLegIndex ?? (delta > 0 ? -1 : result.legs.length);
    const next = Math.max(
      0, Math.min(result.legs.length - 1, current + delta),
    );
    selectLeg(result.legs[next]);
  }, [result.legs, selectedLegIndex, selectLeg]);

  // Step player: advance one leg per tick, focus each, stop at end.
  useEffect(() => {
    if (!playing) return;
    if (result.legs.length === 0) { setPlaying(false); return; }
    const timer = window.setInterval(() => {
      setSelectedLegIndex((current) => {
        const next = (current ?? -1) + 1;
        if (next >= result.legs.length) {
          setPlaying(false);
          return current;
        }
        const leg = result.legs[next];
        setOverlayOn(true);
        focusLeg(leg);
        return next;
      });
    }, 1400);
    return () => window.clearInterval(timer);
  }, [playing, result.legs, focusLeg]);

  const appendStops = useCallback((
    stops: readonly ItineraryStop[], segment: boolean, what: string,
  ) => {
    if (stops.length === 0) {
      onToast?.(`Nothing to import from ${what}.`);
      return;
    }
    const appended = appendItineraryStops(itinerary, stops, { segment });
    onItineraryChange(appended.itinerary);
    setOverlayOn(true);
    onToast?.(`Added ${appended.added} stop(s) from ${what}`
      + `${appended.truncated ? ' (truncated at stop cap)' : ''}.`);
  }, [itinerary, onItineraryChange, onToast]);

  const addStop = useCallback((stop: ItineraryStop) => {
    appendStops([{
      ...stop,
      id: nextItineraryStopId(itinerary),
      breakBefore: itinerary.stops.length === 0 ? true : stop.breakBefore,
    }], false, 'search');
  }, [appendStops, itinerary]);

  const addSelection = useCallback(() => {
    if (!selectionId) {
      onToast?.('Select a pin, component, or net in the viewer first.');
      return;
    }
    const ep = resolveEndpoint(graph, selectionId);
    if (!ep || ep.kind === 'lead') {
      onToast?.('Current selection does not resolve to a probe stop.');
      return;
    }
    addStop(createItineraryStop({
      id: 'stop-selection', kind: ep.kind, spec: ep.label,
    }));
  }, [addStop, graph, onToast, selectionId]);

  const importRoute = useCallback(() => {
    appendStops(
      itineraryStopsFromRoute(graph, pathFrom, pathTo),
      true, 'active route',
    );
  }, [appendStops, graph, pathFrom, pathTo]);

  const importChanges = useCallback(() => {
    appendStops(
      itineraryStopsFromDiffRows(graph, diffRows),
      true, 'Changes',
    );
  }, [appendStops, diffRows, graph]);

  const importMods = useCallback(() => {
    appendStops(
      itineraryStopsFromActiveMods(graph, reworkMods ?? [], virtualJumpers ?? []),
      true, 'active rework mods',
    );
  }, [appendStops, graph, reworkMods, virtualJumpers]);

  const addModEndpoints = useCallback((mod: ReworkMod) => {
    const stops = itineraryStopsFromActiveMods(
      graph, [mod], virtualJumpers ?? [],
    );
    appendStops(
      stops.length > 0 ? stops : itineraryStopsFromMod(mod),
      true, mod.label,
    );
  }, [appendStops, graph, virtualJumpers]);

  const clearItinerary = useCallback(() => {
    onItineraryChange(emptyVerificationItinerary(itinerary.name));
    setSelectedLegIndex(null);
    setPlaying(false);
  }, [itinerary.name, onItineraryChange]);

  const signature = verificationItinerarySignature({
    boardKey: boardKey ?? null,
    scenarioName: scenarioName ?? null,
    removedIds: [...(removedComponentIds ?? [])],
    dnpSyncOn,
    jumperSyncOn,
    jumpers: virtualJumpers ?? [],
    lifted: liftedLeads ?? [],
    itinerary,
    viewMode,
    selectedLegIndex,
  });
  const signatureRef = useRef(signature);
  signatureRef.current = signature;

  const handleExport = useCallback(async () => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    try {
      const model: VerificationItineraryExportModel = {
        boardName,
        scenarioName: scenarioName ?? null,
        exportedAtIso: new Date().toISOString(),
        itinerary,
        result,
        viewMode,
        selectedLegIndex,
      };
      await exportVerificationItinerary({
        model,
        signature: signatureRef.current,
        getLiveSignature: () => signatureRef.current,
        localRedact: redact,
        boardName,
        sourceSha256: boardKey
          || getActiveExportContext().boardIdentity.sourceSha256 || null,
        captureView: async () => {
          const priorOverlayOn = overlayOn;
          try {
            if (!priorOverlayOn) setOverlayOn(true);
            const painted = await waitForOverlayPaint(
              overlay.result.legs.map((leg) => leg.legId),
            );
            if (!painted) {
              throw new Error(
                'Itinerary overlay did not paint in time for capture.',
              );
            }
            if (!onCaptureItineraryView) {
              throw new Error('3D view capture is unavailable.');
            }
            return await onCaptureItineraryView(model);
          } finally {
            if (!priorOverlayOn && overlayOnRef.current) {
              setOverlayOn(false);
            }
          }
        },
        downloadText: (content, filename, opts) =>
          downloadTextFile(content, filename, 'text/markdown;charset=utf-8', opts),
        downloadBundle: (bytes, filename, opts) =>
          downloadBlobFile(
            new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
            filename, opts,
          ),
        toast: (msg) => onToast?.(msg),
      });
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  }, [boardKey, boardName, itinerary, onCaptureItineraryView, onToast,
    overlay, overlayOn, redact, result, scenarioName, selectedLegIndex,
    viewMode]);

  return {
    viewMode, setViewMode,
    selectedLegIndex,
    overlayOn, setOverlayOn,
    exporting,
    playing, setPlaying,
    result,
    overlay,
    selectLeg,
    stepLeg,
    addStop,
    addSelection,
    importRoute,
    importChanges,
    importMods,
    addModEndpoints,
    clearItinerary,
    handleExport,
  };
}
