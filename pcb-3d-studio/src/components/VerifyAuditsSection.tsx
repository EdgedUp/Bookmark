import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import type { IpcStackupData } from '../core/ipcStackupParser';
import type { PinSummary } from '../core/pluginTypes';
import type { EmcAuditResult, EmcFinding } from '../plugins/emc/emcStitching';
import {
  classifyEmcNet,
  EMC_DEFAULT_SETTINGS,
  normalizeEmcSettingsRecord,
  type EmcPanelSettings,
} from '../plugins/emc/emcSettings';
import type { PdnAuditResult, PdnFinding } from '../plugins/pdn/pdnDecoupling';
import {
  PDN_DEFAULT_SETTINGS,
  normalizePdnSettingsRecord,
  pdnRunSignature as computePdnSignature,
  type PdnPanelSettings,
} from '../plugins/pdn/pdnSettings';
import type { TestcovAuditResult, TestcovFinding } from '../plugins/testcov/testCoverage';
import {
  TESTCOV_DEFAULT_SETTINGS,
  normalizeTestcovSettingsRecord,
  testcovRunSignature as computeTestcovSignature,
  type TestcovPanelSettings,
} from '../plugins/testcov/testcovSettings';
import type { PendingFindingDraft } from '../plugins/review/ReviewPanel';
import type { VirtualJumper } from '../plugins/rework/reworkJumperSync';
import type { PlanePeekControls } from '../plugins/signals/planePeek';
import {
  APP_STORAGE_KEYS,
  readAppStorage,
  writeAppStorage,
} from '../utils/appStorage';

const EmcPanel = lazy(() =>
  import('../plugins/emc/EmcPanel').then((m) => ({ default: m.EmcPanel })),
);
const PdnPanel = lazy(() =>
  import('../plugins/pdn/PdnPanel').then((m) => ({ default: m.PdnPanel })),
);
const TestcovPanel = lazy(() =>
  import('../plugins/testcov/TestcovPanel').then((m) => ({ default: m.TestcovPanel })),
);

export interface AuditRunEntry<TResult, TFinding> {
  result: TResult;
  signature: string;
  activeFinding: TFinding | null;
  geo: unknown;
  sha: string;
  removedKey: string;
  stale: boolean;
  waivedCount?: number;
}

export interface VerifyAuditsState {
  emc: AuditRunEntry<EmcAuditResult, EmcFinding> | null;
  pdn: AuditRunEntry<PdnAuditResult, PdnFinding> | null;
  testcov: AuditRunEntry<TestcovAuditResult, TestcovFinding> | null;
}

export const EMPTY_VERIFY_AUDITS_STATE: VerifyAuditsState = {
  emc: null,
  pdn: null,
  testcov: null,
};

export interface VerifyAuditsSectionProps {
  geometry: IpcBoardGeometry | null;
  stackup: IpcStackupData | null;
  boardName: string;
  boardSha256: string;
  redactionEnabled: boolean;
  removedRefDes: ReadonlySet<string>;
  removedKey: string;
  virtualJumpers: readonly VirtualJumper[];
  pins: readonly PinSummary[];
  viewerRef: RefObject<BoardViewerElement | null>;
  audits: VerifyAuditsState;
  onAuditsChange: Dispatch<SetStateAction<VerifyAuditsState>>;
  highlightNet: (targetId: string, netName: string, color: string) => void;
  planePeek: PlanePeekControls;
  onDraftFinding: (draft: PendingFindingDraft, toastMessage: string) => void;
  onPinAuditAnnotation?: (ann: {
    id: string;
    targetId: string;
    targetLabel: string;
    title: string;
    note: string;
    category: 'Electrical';
    severity: 'info' | 'warning' | 'critical';
    status: 'open';
    anchor: 'top';
    createdAt: string;
  }, toastMessage: string) => void;
  onAddNetItinerary: (netName: string) => void;
  onToast: (msg: string) => void;
}

const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw);

function computeGeoFingerprint(g: IpcBoardGeometry | null): string {
  if (!g) return '';
  let h = 2166136261;
  const mix = (n: number) => { h ^= n | 0; h = Math.imul(h, 16777619); };
  mix(g.pads.length); mix(g.components.length); mix(g.holes.length);
  mix(g.traces.length); mix(g.polygons?.length ?? 0);
  const mixStr = (v: string) => {
    for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i));
  };
  for (const pad of g.pads) {
    mix(Math.round(pad.x * 100)); mix(Math.round(pad.y * 100));
    mix(Math.round((pad.widthMm || 0) * 1000));
    mix(Math.round((pad.heightMm || 0) * 1000));
    mixStr(pad.net ?? ''); mixStr(pad.layerName ?? '');
    mixStr(pad.componentRef ?? ''); mixStr(pad.pin ?? '');
  }
  for (const hole of g.holes) {
    mix(Math.round(hole.x * 100)); mix(Math.round(hole.y * 100));
    mix(Math.round(hole.diameterMm * 1000));
    mixStr(hole.net ?? ''); mixStr(hole.fromLayer ?? ''); mixStr(hole.toLayer ?? '');
  }
  for (const c of g.components) {
    mixStr(c.refDes); mixStr(c.part ?? ''); mixStr(c.side ?? '');
    mix(Math.round(c.x * 100)); mix(Math.round(c.y * 100));
  }
  for (const t of g.traces) {
    mix(Math.round(t.x1 * 100)); mix(Math.round(t.y1 * 100));
    mix(Math.round(t.x2 * 100)); mix(Math.round(t.y2 * 100));
    mixStr(t.net ?? ''); mixStr(t.layerName ?? '');
  }
  mix(g.slots?.length ?? 0); mix(g.maskOpenings?.length ?? 0);
  return (h >>> 0).toString(16);
}

function computeLegacyGeoFingerprint(g: IpcBoardGeometry | null): string {
  if (!g) return '';
  let h = 2166136261;
  const mix = (n: number) => { h ^= n | 0; h = Math.imul(h, 16777619); };
  mix(g.pads.length); mix(g.components.length); mix(g.holes.length);
  for (const pad of g.pads) {
    mix(Math.round(pad.x * 100)); mix(Math.round(pad.y * 100));
    const net = pad.net ?? '';
    for (let i = 0; i < net.length; i++) mix(net.charCodeAt(i));
  }
  return (h >>> 0).toString(16);
}

function pointInPolygon(x: number, y: number, pts: ReadonlyArray<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x; const yi = pts[i].y;
    const xj = pts[j].x; const yj = pts[j].y;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function polygonAreaAndBbox(pts: ReadonlyArray<{ x: number; y: number }>) {
  let a = 0;
  const bb = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  pts.forEach((pt, i) => {
    const q = pts[(i + 1) % pts.length];
    a += pt.x * q.y - q.x * pt.y;
    bb.minX = Math.min(bb.minX, pt.x); bb.maxX = Math.max(bb.maxX, pt.x);
    bb.minY = Math.min(bb.minY, pt.y); bb.maxY = Math.max(bb.maxY, pt.y);
  });
  return { areaMm2: Math.abs(a) / 2, bboxMm: bb };
}

function isBottomSideLayer(geometry: IpcBoardGeometry | null, layerName: string | null | undefined): boolean {
  if (layerName == null) return false;
  const layers = geometry?.conductorLayers ?? [];
  const declaredSide = (geometry?.layerSides?.[layerName] ?? '').toUpperCase();
  if (declaredSide === 'TOP') return false;
  const idx = layers.indexOf(layerName);
  if (declaredSide === 'INTERNAL' && idx > 0 && idx < layers.length - 1) return false;
  return (
    declaredSide === 'BOTTOM'
    || (layers.length > 1 && layerName === layers[layers.length - 1])
    || /(^|[_\-.\s])bot(tom)?([_\-.\s]|$)|^b\./i.test(layerName)
  );
}

function focusBoardLocation(opts: {
  viewer: BoardViewerElement | null;
  geometry: IpcBoardGeometry | null;
  xMm: number;
  yMm: number;
  layerName?: string | null;
}): void {
  const { viewer, geometry, xMm, yMm, layerName } = opts;
  if (!viewer?.loaded) return;
  const bounds = viewer.getBoardBounds();
  const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
  const diag = bounds
    ? Math.hypot(bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2])
    : 0.2;
  const lift = Math.min(0.12, Math.max(0.012, diag * 0.09));
  const tx = xMm / 1000;
  const tz = -yMm / 1000;
  const bottomSide = isBottomSideLayer(geometry, layerName);
  viewer.setCameraState(
    {
      target: [tx, yCenter, tz],
      position: [tx, yCenter + (bottomSide ? -lift : lift), tz + lift * 0.7],
    },
    true,
  );
}

function mapAuditSeverity(severity: 'severe' | 'warning' | 'info' | string): 'major' | 'minor' | 'info' {
  return severity === 'severe' ? 'major' : severity === 'warning' ? 'minor' : 'info';
}

export function VerifyAuditsSection({
  geometry,
  stackup,
  boardName,
  boardSha256,
  redactionEnabled,
  removedRefDes,
  removedKey,
  virtualJumpers,
  pins,
  viewerRef,
  audits,
  onAuditsChange,
  highlightNet,
  planePeek,
  onDraftFinding,
  onPinAuditAnnotation,
  onAddNetItinerary,
  onToast,
}: VerifyAuditsSectionProps) {
  const [emcSettingsByBoard, setEmcSettingsByBoard] = useState<
    Record<string, EmcPanelSettings>>(() => normalizeEmcSettingsRecord(
    readAppStorage(APP_STORAGE_KEYS.emcSettings, {
      version: 1, defaultValue: {}, validate: isRecord,
    }),
  ));
  const [pdnSettingsByBoard, setPdnSettingsByBoard] = useState<
    Record<string, PdnPanelSettings>>(() => normalizePdnSettingsRecord(
    readAppStorage(APP_STORAGE_KEYS.pdnSettings, {
      version: 1, defaultValue: {}, validate: isRecord,
    }),
  ));
  const [testcovSettingsByBoard, setTestcovSettingsByBoard] = useState<
    Record<string, TestcovPanelSettings>>(() => normalizeTestcovSettingsRecord(
    readAppStorage(APP_STORAGE_KEYS.testcovSettings, {
      version: 1, defaultValue: {}, validate: isRecord,
    }),
  ));

  // Prefixed key: integer-like board names would reorder in JS objects and break LRU pruning.
  const emcBoardSettingsKey = `b:${boardSha256 || boardName || 'unsaved'}`;
  const emcBoardLoaded = Boolean(boardSha256 || boardName);
  const emcSettings = emcSettingsByBoard[emcBoardSettingsKey]
    ?? emcSettingsByBoard[boardSha256 || boardName || 'unsaved']
    ?? (emcBoardLoaded ? undefined : emcSettingsByBoard['b:unsaved'])
    ?? EMC_DEFAULT_SETTINGS;

  // Migrate pre-load ('unsaved') settings to the first loaded board once.
  useEffect(() => {
    if (!emcBoardLoaded) return;
    setEmcSettingsByBoard((prev) => {
      const migrated = prev['b:unsaved'] ?? prev.unsaved;
      if (!migrated) return prev;
      const { 'b:unsaved': _u, unsaved: _legacy, ...rest } = prev;
      const merged = normalizeEmcSettingsRecord(
        prev[emcBoardSettingsKey] ? rest : { ...rest, [emcBoardSettingsKey]: migrated },
      );
      writeAppStorage(APP_STORAGE_KEYS.emcSettings, merged, 1);
      return merged;
    });
  }, [emcBoardSettingsKey, emcBoardLoaded]);

  const setEmcSettings = useCallback((next: EmcPanelSettings) => {
    setEmcSettingsByBoard((prev) => {
      const legacyKey = boardSha256 || boardName || 'unsaved';
      const { [emcBoardSettingsKey]: _drop, [legacyKey]: _legacy, ...rest } = prev;
      const merged = normalizeEmcSettingsRecord({ ...rest, [emcBoardSettingsKey]: next });
      const written = writeAppStorage(APP_STORAGE_KEYS.emcSettings, merged, 1);
      if (!written.ok) {
        queueMicrotask(() => onToast('EMC settings could not be saved (storage full/unavailable).'));
      }
      return merged;
    });
  }, [boardName, boardSha256, emcBoardSettingsKey, onToast]);

  const geoFingerprint = useMemo(() => computeGeoFingerprint(geometry), [geometry]);
  const legacyGeoFingerprint = useMemo(() => computeLegacyGeoFingerprint(geometry), [geometry]);
  const boardSettingsKey = boardSha256 && !boardSha256.startsWith('fnv-')
    ? `b:${boardSha256}`
    : geometry ? `g:${geoFingerprint}` : 'b:unsaved';

  const pdnSettings = pdnSettingsByBoard[boardSettingsKey] ?? PDN_DEFAULT_SETTINGS;
  const testcovSettings = testcovSettingsByBoard[boardSettingsKey] ?? TESTCOV_DEFAULT_SETTINGS;

  useEffect(() => {
    if (!boardSha256) return;
    setPdnSettingsByBoard((prev) => {
      const legacyNameKey = boardName ? `b:${boardName}` : '';
      const legacyGeoKey = legacyGeoFingerprint ? `g:${legacyGeoFingerprint}` : '';
      const geoKey = geoFingerprint ? `g:${geoFingerprint}` : '';
      const sourceKeys = [geoKey, legacyGeoKey, legacyNameKey, 'b:unsaved']
        .filter((k) => k && k !== boardSettingsKey && prev[k]);
      if (!sourceKeys.length) return prev;
      const rest = { ...prev };
      const migrated = rest[sourceKeys[0]];
      for (const k of sourceKeys) delete rest[k];
      delete rest['b:unsaved'];
      delete rest.unsaved;
      const merged = normalizePdnSettingsRecord(
        prev[boardSettingsKey] ? rest : { ...rest, [boardSettingsKey]: migrated },
      );
      writeAppStorage(APP_STORAGE_KEYS.pdnSettings, merged, 1);
      return merged;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardSettingsKey, boardSha256, boardName]);

  useEffect(() => {
    if (!geometry) return;
    setTestcovSettingsByBoard((prev) => {
      if (boardSettingsKey === 'b:unsaved') return prev;
      const legacyGeoKey = legacyGeoFingerprint ? `g:${legacyGeoFingerprint}` : '';
      const geoKey = geoFingerprint ? `g:${geoFingerprint}` : '';
      const sourceKeys = [geoKey, legacyGeoKey, 'b:unsaved', 'unsaved']
        .filter((k) => k && k !== boardSettingsKey && prev[k]);
      if (!sourceKeys.length) return prev;
      const rest = { ...prev };
      const migrated = rest[sourceKeys[0]];
      for (const k of sourceKeys) delete rest[k];
      delete rest['b:unsaved'];
      delete rest.unsaved;
      const merged = normalizeTestcovSettingsRecord(
        prev[boardSettingsKey] ? rest : { ...rest, [boardSettingsKey]: migrated },
      );
      writeAppStorage(APP_STORAGE_KEYS.testcovSettings, merged, 1);
      return merged;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardSettingsKey, geometry]);

  const setPdnSettings = useCallback((next: PdnPanelSettings) => {
    setPdnSettingsByBoard((prev) => {
      const { [boardSettingsKey]: _drop, ...rest } = prev;
      const merged = normalizePdnSettingsRecord({ ...rest, [boardSettingsKey]: next });
      const written = writeAppStorage(APP_STORAGE_KEYS.pdnSettings, merged, 1);
      if (!written.ok) {
        queueMicrotask(() => onToast('PDN settings could not be saved (storage full/unavailable).'));
      }
      return merged;
    });
  }, [boardSettingsKey, onToast]);

  const setTestcovSettings = useCallback((next: TestcovPanelSettings) => {
    setTestcovSettingsByBoard((prev) => {
      const { [boardSettingsKey]: _drop, ...rest } = prev;
      const merged = normalizeTestcovSettingsRecord({ ...rest, [boardSettingsKey]: next });
      const written = writeAppStorage(APP_STORAGE_KEYS.testcovSettings, merged, 1);
      if (!written.ok) {
        queueMicrotask(() => onToast('Test coverage settings could not be saved (storage full/unavailable).'));
      }
      return merged;
    });
  }, [boardSettingsKey, onToast]);

  const emcEntry = audits.emc && audits.emc.geo === geometry && audits.emc.sha === boardSha256
    ? audits.emc : null;
  const pdnEntry = audits.pdn && audits.pdn.geo === geometry && audits.pdn.sha === boardSha256
    ? audits.pdn : null;
  const testcovEntry = audits.testcov && audits.testcov.geo === geometry && audits.testcov.sha === boardSha256
    ? audits.testcov : null;

  const pdnCurrentSignature = useMemo(() => computePdnSignature({
    boardSha256: boardSha256 || null,
    geometry,
    settings: pdnSettings,
    removedRefDes,
  }), [boardSha256, geometry, pdnSettings, removedRefDes]);

  const testcovCurrentSignature = useMemo(() => computeTestcovSignature({
    boardSha256: boardSha256 || null,
    geometry,
    settings: testcovSettings,
    removedRefDes,
  }), [boardSha256, geometry, testcovSettings, removedRefDes]);

  const pdnStale = Boolean(pdnEntry) && pdnEntry!.signature !== pdnCurrentSignature;
  const testcovStale = Boolean(testcovEntry) && testcovEntry!.signature !== testcovCurrentSignature;

  // Keep parent overlay/status stale flags in sync with settings changes made inside this panel.
  useEffect(() => {
    if (!pdnEntry || pdnEntry.stale === pdnStale) return;
    onAuditsChange((prev) => (prev.pdn === pdnEntry ? { ...prev, pdn: { ...pdnEntry, stale: pdnStale } } : prev));
  }, [pdnEntry, pdnStale, onAuditsChange]);

  useEffect(() => {
    if (!testcovEntry || testcovEntry.stale === testcovStale) return;
    onAuditsChange((prev) => (
      prev.testcov === testcovEntry ? { ...prev, testcov: { ...testcovEntry, stale: testcovStale } } : prev
    ));
  }, [testcovEntry, testcovStale, onAuditsChange]);

  const emcJumpers = useMemo(() => {
    if (!virtualJumpers.length || !geometry) return [];
    const pinById = new Map(pins.map((pin) => [pin.id, pin]));
    const padByKey = new Map<string, { x: number; y: number }>();
    for (const pad of geometry.pads) {
      if (pad.componentRef && pad.pin) {
        const k = `${pad.componentRef}.${pad.pin}`;
        if (!padByKey.has(k)) padByKey.set(k, { x: pad.x, y: pad.y });
      }
    }
    const splitTags = (v: string) => new Set(
      v.split(/[,\s]+/).filter(Boolean).map((n) => n.toLowerCase()),
    );
    const emcTags = {
      ground: splitTags(emcSettings.groundTags),
      power: splitTags(emcSettings.powerTags),
      signal: splitTags(emcSettings.signalTags),
      highSpeed: splitTags(emcSettings.highSpeedTags),
    };
    const out: Array<{ xMm: number; yMm: number; netName: string }> = [];
    for (const j of virtualJumpers) {
      const ends = [j.fromPinId, j.toPinId].map((id) => {
        const pin = pinById.get(id);
        if (!pin?.netName) return null;
        const pad = padByKey.get(`${pin.refDes}.${pin.number}`);
        return pad ? { ...pad, netName: pin.netName } : null;
      });
      const [a, b] = ends;
      if (!a || !b) continue;
      const aGnd = classifyEmcNet(a.netName, emcTags) === 'ground';
      const bGnd = classifyEmcNet(b.netName, emcTags) === 'ground';
      if (aGnd && !bGnd) out.push({ xMm: b.x, yMm: b.y, netName: a.netName });
      else if (bGnd && !aGnd) out.push({ xMm: a.x, yMm: a.y, netName: b.netName });
    }
    return out;
  }, [virtualJumpers, pins, geometry, emcSettings]);

  const handleFocus = useCallback((
    f: { netName: string; xMm: number; yMm: number; layerName?: string | null },
    color: string,
    skipBoardNetHighlight = false,
  ) => {
    if (redactionEnabled) {
      onToast('Focus withheld while redaction is on (location is board geometry).');
      return;
    }
    if (!skipBoardNetHighlight || f.netName !== '(board)') {
      highlightNet(`net/${f.netName}`, f.netName, color);
    }
    focusBoardLocation({
      viewer: viewerRef.current,
      geometry,
      xMm: f.xMm,
      yMm: f.yMm,
      layerName: f.layerName,
    });
  }, [geometry, highlightNet, onToast, redactionEnabled, viewerRef]);

  const handleAddItinerary = useCallback((netName: string) => {
    if (redactionEnabled) {
      onToast('Itinerary stop withheld while redaction is on (stop stores the net name).');
      return;
    }
    if (netName === '(board)') {
      onToast('Board-level finding has no net for an itinerary stop.');
      return;
    }
    onAddNetItinerary(netName);
  }, [onAddNetItinerary, onToast, redactionEnabled]);

  const handlePeekEmc = useCallback((f: EmcFinding) => {
    if (redactionEnabled) {
      onToast('Peek withheld while redaction is on (plane/net identity).');
      return;
    }
    const layerName = f.referenceLayerName ?? f.layerName;
    const netName = f.referenceNetName ?? f.netName;
    if (!layerName) { onToast('No plane layer for this EMC finding.'); return; }
    let areaMm2 = 0;
    let bboxMm = { minX: f.xMm - 10, minY: f.yMm - 10, maxX: f.xMm + 10, maxY: f.yMm + 10 };
    let estimated = true;
    for (const poly of geometry?.polygons ?? []) {
      if (poly.isHole || poly.layerName !== layerName || poly.net !== netName || poly.points.length < 3) continue;
      const measured = polygonAreaAndBbox(poly.points);
      if (measured.areaMm2 > areaMm2) {
        areaMm2 = measured.areaMm2;
        bboxMm = measured.bboxMm;
        estimated = false;
      }
    }
    planePeek.onToggle({ layerName, netName, areaMm2: areaMm2 || 10000, estimated, bboxMm });
  }, [geometry, onToast, planePeek, redactionEnabled]);

  const handlePeekPdn = useCallback((f: PdnFinding) => {
    if (redactionEnabled) {
      onToast('Peek withheld while redaction is on (plane/net identity).');
      return;
    }
    if (!f.layerName) { onToast('No plane layer for this PDN finding.'); return; }
    let areaMm2 = 0;
    let bboxMm = { minX: f.xMm - 10, minY: f.yMm - 10, maxX: f.xMm + 10, maxY: f.yMm + 10 };
    let estimated = true;
    let bestScore = Infinity;
    for (const poly of geometry?.polygons ?? []) {
      if (poly.isHole || poly.layerName !== f.layerName || poly.net !== f.netName || poly.points.length < 3) continue;
      const { areaMm2: a, bboxMm: bb } = polygonAreaAndBbox(poly.points);
      const contains = f.xMm >= bb.minX && f.xMm <= bb.maxX
        && f.yMm >= bb.minY && f.yMm <= bb.maxY
        && pointInPolygon(f.xMm, f.yMm, poly.points);
      const centerDist = Math.hypot((bb.minX + bb.maxX) / 2 - f.xMm, (bb.minY + bb.maxY) / 2 - f.yMm);
      const score = contains ? centerDist : 1e6 + centerDist;
      if (score < bestScore) {
        bestScore = score;
        areaMm2 = a;
        bboxMm = bb;
        estimated = !contains;
      }
    }
    planePeek.onToggle({ layerName: f.layerName, netName: f.netName, areaMm2: areaMm2 || 10000, estimated, bboxMm });
  }, [geometry, onToast, planePeek, redactionEnabled]);

  const handlePinAudit = useCallback((
    kind: 'EMC' | 'PDN' | 'Test coverage',
    f: { category: string; severity: string; netName: string; layerName?: string | null; evidence: string; refDes?: string },
  ) => {
    if (redactionEnabled) {
      onToast('3D pin withheld while redaction is on (pin stores target/evidence).');
      return;
    }
    const targetId = f.refDes
      ? `cmp/${f.refDes}`
      : (f.netName && f.netName !== '(board)' ? `net/${f.netName}` : '');
    if (!targetId) {
      onToast('Board-level finding has no 3D target to pin.');
      return;
    }
    onPinAuditAnnotation?.({
      id: `${kind.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetId,
      targetLabel: f.refDes || f.netName || f.layerName || targetId,
      title: `${kind} ${f.category}`,
      note: f.evidence,
      category: 'Electrical',
      severity: f.severity === 'severe' ? 'critical' : f.severity === 'warning' ? 'warning' : 'info',
      status: 'open',
      anchor: 'top',
      createdAt: new Date().toISOString(),
    }, `Pinned 3D annotation for ${kind} ${f.category}.`);
  }, [onPinAuditAnnotation, onToast, redactionEnabled]);

  const handleEmcWaiversChange = useCallback((waivedCount: number) => {
    onAuditsChange((prev) => (
      prev.emc && prev.emc.waivedCount !== waivedCount
        ? { ...prev, emc: { ...prev.emc, waivedCount } }
        : prev
    ));
  }, [onAuditsChange]);
  const handlePdnWaiversChange = useCallback((waivedCount: number) => {
    onAuditsChange((prev) => (
      prev.pdn && prev.pdn.waivedCount !== waivedCount
        ? { ...prev, pdn: { ...prev.pdn, waivedCount } }
        : prev
    ));
  }, [onAuditsChange]);
  const handleTestcovWaiversChange = useCallback((waivedCount: number) => {
    onAuditsChange((prev) => (
      prev.testcov && prev.testcov.waivedCount !== waivedCount
        ? { ...prev, testcov: { ...prev.testcov, waivedCount } }
        : prev
    ));
  }, [onAuditsChange]);

  return (
    <>
      <Suspense fallback={null}>
        <EmcPanel
          settings={emcSettings}
          onSettingsChange={setEmcSettings}
          geometry={geometry}
          stackup={stackup}
          boardName={boardName}
          boardSha256={boardSha256 || null}
          redactionEnabled={redactionEnabled}
          removedRefDes={removedRefDes}
          jumpers={emcJumpers}
          result={emcEntry?.result ?? null}
          runSignature={emcEntry?.signature ?? ''}
          activeFindingId={emcEntry?.activeFinding?.id ?? null}
          onSelectFinding={(f) => onAuditsChange((prev) => (
            prev.emc ? { ...prev, emc: { ...prev.emc, activeFinding: f } } : prev
          ))}
          onResultChange={(r, sig) => onAuditsChange((prev) => ({
            ...prev,
            emc: r ? {
              result: r, signature: sig, activeFinding: null,
              geo: geometry, sha: boardSha256, removedKey, stale: false,
            } : null,
          }))}
          onFocusFinding={(f) => handleFocus(f, '#f59e0b')}
          onPeekFinding={handlePeekEmc}
          onCreateFinding={(f) => onDraftFinding(redactionEnabled ? {
            title: `EMC ${f.category}`,
            description: 'EMC finding detail withheld (redaction on). Re-run unredacted for evidence.',
            severity: mapAuditSeverity(f.severity),
            category: 'emc',
            evidence: [],
          } : {
            title: `EMC ${f.category}: ${f.netName}`,
            description: `${f.evidence} ${f.suggestion}`,
            severity: mapAuditSeverity(f.severity),
            category: 'emc',
            evidence: [{ kind: 'other', label: f.netName, id: `net/${f.netName}` }],
          }, 'Drafted Review finding from EMC audit.')}
          onPinAnnotation={onPinAuditAnnotation ? (f) => handlePinAudit('EMC', f) : undefined}
          onWaiversChange={handleEmcWaiversChange}
          onAddItinerary={(f) => handleAddItinerary(f.netName)}
          onToast={onToast}
        />
      </Suspense>

      <Suspense fallback={null}>
        <PdnPanel
          settings={pdnSettings}
          onSettingsChange={setPdnSettings}
          geometry={geometry}
          boardName={boardName}
          boardSha256={boardSha256 || null}
          redactionEnabled={redactionEnabled}
          removedRefDes={removedRefDes}
          result={pdnEntry?.result ?? null}
          runSignature={pdnEntry?.signature ?? ''}
          activeFindingId={pdnEntry?.activeFinding?.id ?? null}
          onSelectFinding={(f) => onAuditsChange((prev) => (
            prev.pdn ? { ...prev, pdn: { ...prev.pdn, activeFinding: f } } : prev
          ))}
          onResultChange={(r, sig) => onAuditsChange((prev) => ({
            ...prev,
            pdn: r ? {
              result: r, signature: sig, activeFinding: null,
              geo: geometry, sha: boardSha256, removedKey, stale: false,
            } : null,
          }))}
          boardKey={boardSettingsKey}
          onFocusFinding={(f) => handleFocus(f, '#f59e0b')}
          onPeekFinding={handlePeekPdn}
          onCreateFinding={(f) => onDraftFinding(redactionEnabled ? {
            title: `PDN ${f.category}`,
            description: 'PDN finding detail withheld (redaction on). Re-run unredacted for evidence.',
            severity: mapAuditSeverity(f.severity),
            category: 'electrical',
            evidence: [],
          } : {
            title: `PDN ${f.category}: ${f.netName}`,
            description: `${f.evidence} ${f.suggestion}`,
            severity: mapAuditSeverity(f.severity),
            category: 'electrical',
            evidence: [{ kind: 'other', label: f.netName, id: `net/${f.netName}` }],
          }, 'Drafted Review finding from PDN audit.')}
          onPinAnnotation={onPinAuditAnnotation ? (f) => handlePinAudit('PDN', f) : undefined}
          onWaiversChange={handlePdnWaiversChange}
          onAddItinerary={(f) => handleAddItinerary(f.netName)}
          onToast={onToast}
        />
      </Suspense>

      <Suspense fallback={null}>
        <TestcovPanel
          settings={testcovSettings}
          onSettingsChange={setTestcovSettings}
          geometry={geometry}
          boardName={boardName}
          boardSha256={boardSha256 || null}
          redactionEnabled={redactionEnabled}
          removedRefDes={removedRefDes}
          result={testcovEntry?.result ?? null}
          runSignature={testcovEntry?.signature ?? ''}
          activeFindingId={testcovEntry?.activeFinding?.id ?? null}
          onSelectFinding={(f) => onAuditsChange((prev) => (
            prev.testcov ? { ...prev, testcov: { ...prev.testcov, activeFinding: f } } : prev
          ))}
          onResultChange={(r, sig) => onAuditsChange((prev) => ({
            ...prev,
            testcov: r ? {
              result: r, signature: sig, activeFinding: null,
              geo: geometry, sha: boardSha256, removedKey, stale: false,
            } : null,
          }))}
          boardKey={boardSettingsKey}
          onFocusFinding={(f) => handleFocus(f, '#38bdf8', true)}
          onCreateFinding={(f) => onDraftFinding(redactionEnabled ? {
            title: `Test coverage ${f.category}`,
            description: 'Test coverage finding detail withheld (redaction on). Re-run unredacted for evidence.',
            severity: mapAuditSeverity(f.severity),
            category: 'electrical',
            evidence: [],
          } : {
            title: `Test coverage ${f.category}: ${f.netName}`,
            description: `${f.evidence} ${f.suggestion}`,
            severity: mapAuditSeverity(f.severity),
            category: 'electrical',
            evidence: f.netName === '(board)' ? []
              : [{ kind: 'other', label: f.netName, id: `net/${f.netName}` }],
          }, 'Drafted Review finding from test coverage audit.')}
          onPinAnnotation={onPinAuditAnnotation ? (f) => handlePinAudit('Test coverage', f) : undefined}
          onWaiversChange={handleTestcovWaiversChange}
          onAddItinerary={(f) => handleAddItinerary(f.netName)}
          onToast={onToast}
        />
      </Suspense>
    </>
  );
}
