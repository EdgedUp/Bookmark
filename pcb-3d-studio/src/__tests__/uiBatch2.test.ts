import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  formatBomDisplayPackage,
  formatBomDisplayPart,
} from '../plugins/bom/bomUtils';
import { serializeBomCsv } from '../plugins/bom/bomExport';
import {
  DRAWER_COMPACT_WIDTH,
  DRAWER_EXPANDED_WIDTH,
  DRAWER_WIDTH_KEY,
  clampDrawerWidth,
  effectiveDrawerWidth,
  isDrawerExpanded,
  loadDrawerWidth,
  saveDrawerWidth,
  toggledDrawerWidth,
} from '../utils/drawerWidth';
import type { BomRow } from '../core/pluginTypes';

const src = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('Batch 2A BOM display formatters (display only)', () => {
  it('strips KiCad/ECAD library prefixes to scannable values', () => {
    expect(formatBomDisplayPart('Resistor_SMD:R_0402_1005Metric_5.1k')).toBe('5.1k');
    expect(formatBomDisplayPart('Resistor_SMD_R_0402_1005Metric_10k')).toBe('10k');
    expect(formatBomDisplayPart('Capacitor_SMD:C_0603_1608Metric_100nF')).toBe('100nF');
    expect(formatBomDisplayPart('Package_TO_SOT_SMD:SOT-23-6_USBLC6-2SC6'))
      .toBe('USBLC6-2SC6');
    expect(formatBomDisplayPart('Package_TO_SOT_SMD_SOT-23-6_USBLC6-2SC6'))
      .toBe('USBLC6-2SC6');
    expect(formatBomDisplayPart('Fuse_Fuse_0402_1005Metric_500mA')).toBe('500mA');
    expect(formatBomDisplayPart('LED_SMD_LED_0402_1005Metric_PWR/USR LED'))
      .toBe('PWR/USR LED');
    expect(formatBomDisplayPart('Package_SO_TSSOP-20_4.4x6.5mm_P0.65mm_~'))
      .toBe('TSSOP-20');
    expect(formatBomDisplayPart(
      'Connector_USB_USB_C_Receptacle_HRO_TYPE-C-31-M-12_USB_C_Receptacle_USB2.0',
    )).toBe('TYPE-C-31-M-12');
  });

  it('strips library prefixes to scannable footprints', () => {
    expect(formatBomDisplayPackage('Package_TO_SOT_SMD:SOT-23-6')).toBe('SOT-23-6');
    expect(formatBomDisplayPackage('Resistor_SMD:R_0402_1005Metric')).toBe('R_0402');
    expect(formatBomDisplayPackage('R_0402_1005Metric_5')).toBe('R_0402');
    expect(formatBomDisplayPackage('C_0402_1005Metric_9')).toBe('C_0402');
    expect(formatBomDisplayPackage('SOT-23-6_4')).toBe('SOT-23-6');
    expect(formatBomDisplayPackage('TSSOP-20_4.4x6.5mm_P0.65mm_10')).toBe('TSSOP-20');
    expect(formatBomDisplayPackage('USB_C_Receptacle_HRO_TYPE-C-31-M-12_8'))
      .toBe('TYPE-C-31-M-12');
  });

  it('never mangles real MPNs containing colon or underscore', () => {
    for (const mpn of [
      'ABC:123-456', 'TE:1-234567-8', 'LM317_T', 'ABC_DEF_123',
      'STM32F103C8T6', 'RC0402FR-0710KL', 'GRM155R71C104KA88D',
      '1-234567-8', 'X7R_0603_CUSTOM', 'MFR:PN_001_X',
    ]) {
      expect(formatBomDisplayPart(mpn)).toBe(mpn);
    }
    for (const pkg of ['ABC_DEF_123', 'CUSTOM_PKG_X', 'QFN-32', '0402']) {
      expect(formatBomDisplayPackage(pkg)).toBe(pkg);
    }
    expect(formatBomDisplayPart('')).toBe('');
    expect(formatBomDisplayPart(null)).toBe('');
    expect(formatBomDisplayPackage(undefined)).toBe('');
  });

  it('export keeps raw part/package (formatter is display-only)', () => {
    const row: BomRow = {
      id: 'cmp/R5', refDes: 'R5',
      partNumber: 'Resistor_SMD:R_0402_1005Metric_5.1k',
      packageName: 'Package_TO_SOT_SMD:SOT-23-6',
      side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 2,
      nets: [], attributes: {}, extras: {}, matchedExternal: false,
    };
    const csv = serializeBomCsv([row], [], new Set(['cmp/R5']), 2, 'My Scenario');
    expect(csv).toContain('Resistor_SMD:R_0402_1005Metric_5.1k');
    expect(csv).toContain('Package_TO_SOT_SMD:SOT-23-6');
    expect(csv).toContain('My Scenario');
    // Row object untouched by formatting.
    expect(formatBomDisplayPart(row.partNumber)).toBe('5.1k');
    expect(row.partNumber).toBe('Resistor_SMD:R_0402_1005Metric_5.1k');
  });

  it('BOM panel: icon actions, DNP badge, menus, accordion, raw tooltip', () => {
    const panel = src('../plugins/bom/BomCrossProbePanel.tsx');
    expect(panel).toContain('data-testid="bom-whatif-toggle"');
    expect(panel).toContain('aria-pressed={manualRemoved}');
    expect(panel).toContain('<EyeOff');
    expect(panel).toContain('<RotateCcw');
    expect(panel).toContain('data-testid="bom-dnp-badge"');
    expect(panel).toContain('!isPopulatedValue(row.populate)');
    expect(panel).toContain('title={row.partNumber}');
    expect(panel).toContain('title={row.packageName}');
    expect(panel).toContain('formatBomDisplayPart(row.partNumber)');
    expect(panel).toContain('formatBomDisplayPackage(row.packageName)');
    expect(panel).toContain('data-testid="bom-import-sync-menu-btn"');
    expect(panel).toContain('data-testid="bom-export-menu-btn"');
    expect(panel).toContain('id="bomMergeUploadBtn"');
    expect(panel).toContain('id="bomExportCsvBtn"');
    expect(panel).toContain('data-testid="whatif-scenarios-accordion"');
    expect(panel).not.toContain('<details\n            open');
    // Undo sits immediately after Removed(N).
    const removedIdx = panel.indexOf('Removed ({depop.effectiveRemovedCount');
    const undoIdx = panel.indexOf('data-testid="bom-whatif-undo-btn"');
    const hideIdx = panel.indexOf('Hide all DNP');
    expect(removedIdx).toBeGreaterThan(-1);
    expect(undoIdx).toBeGreaterThan(removedIdx);
    expect(undoIdx).toBeLessThan(hideIdx);
    // Search/sort still read raw fields.
    expect(panel).toContain('row.partNumber,\n        row.packageName,');
    expect(panel).toContain("naturalCompare(a[sortKey], b[sortKey])");
  });
});

describe('Batch 2A drawer expand/compact + persist/clamp', () => {
  it('toggles 392 <-> 540 and clamps drag widths', () => {
    expect(toggledDrawerWidth(DRAWER_COMPACT_WIDTH)).toBe(DRAWER_EXPANDED_WIDTH);
    expect(toggledDrawerWidth(DRAWER_EXPANDED_WIDTH)).toBe(DRAWER_COMPACT_WIDTH);
    expect(isDrawerExpanded(540)).toBe(true);
    expect(isDrawerExpanded(392)).toBe(false);
    expect(clampDrawerWidth(100)).toBe(320);
    expect(clampDrawerWidth(9999)).toBe(640);
    expect(clampDrawerWidth(Number.NaN)).toBe(392);
  });

  it('persists under dla-pcb3d-drawer-width-v1; 58vw clamp does not overwrite', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    };
    expect(loadDrawerWidth(storage)).toBe(392);
    saveDrawerWidth(540, storage);
    expect(store.get(DRAWER_WIDTH_KEY)).toBe('540');
    expect(loadDrawerWidth(storage)).toBe(540);
    // Narrow desktop window: rendered width clamps to 58vw, but the
    // stored preference stays 540 for when the window widens.
    expect(effectiveDrawerWidth(540, 800)).toBe(464);
    expect(effectiveDrawerWidth(540, 1600)).toBe(540);
    expect(loadDrawerWidth(storage)).toBe(540);
    saveDrawerWidth(9999, storage);
    expect(loadDrawerWidth(storage)).toBe(640);
  });

  it('inspector header exposes the toggle and keeps drag-resize + 58vw', () => {
    const inspector = src('../components/WorkspaceInspector.tsx');
    expect(inspector).toContain('data-testid="drawer-expand-toggle"');
    expect(inspector).toContain('toggledDrawerWidth(drawerWidth)');
    expect(inspector).toContain('sm:max-w-[58vw]');
    expect(inspector).toContain('id="inspectorResizeHandle"');
  });
});

describe('Batch 2A ElementDetailsCard selected-only actions', () => {
  it('actions render only in the !isHovered block', () => {
    const card = src('../components/ElementDetailsCard.tsx');
    const hoverGuard = card.indexOf('{!isHovered && (');
    for (const id of [
      'element-action-remove-restore',
      'element-action-rework-dnp',
      'element-action-cross-probe',
    ]) {
      expect(card.indexOf(id)).toBeGreaterThan(hoverGuard);
    }
    expect(card).toContain('aria-pressed={isManuallyRemoved}');
  });
});

import { WORKSPACES } from '../config/workspaces';
import {
  createReviewSession, ingestAutoFindings, isReviewStarted, updateChecklistItem,
} from '../plugins/review/review';
import { drawerOpenOnLoad } from '../state/viewerStore';
import { encodeViewStateHash } from '../utils/urlState';

describe('Batch 2B chrome / empty / a11y / mobile', () => {
  it('Design Checks label replaces DFM/ERC, engine detail in description', () => {
    const drc = WORKSPACES.flatMap((w) => w.tools).find((t) => t.id === 'drc')!;
    expect(drc.label).toBe('Design Checks');
    expect(drc.shortLabel).toBe('Design Checks');
    expect(drc.description).toContain('DFM/ERC engine');
    expect(src('../plugins/drc/DrcPanel.tsx')).toContain('>Design Checks</span>');
    expect(src('../hooks/useCommandPaletteEntries.ts'))
      .toContain('Run Design Checks (Worker)');
  });

  it('single adaptive ECAD button; boardName visible on desktop', () => {
    const toolbar = src('../components/TopToolbar.tsx');
    expect(toolbar.match(/id="pcbOpenInEcadCrossProbeBtn"/g)).toHaveLength(1);
    expect(toolbar).toContain('ECAD · ${crossProbeLabel}');
    expect(toolbar).toContain("aria-label={crossProbeLabel");
    expect(toolbar).not.toContain('Open in ECAD Cross-Probe\n            </button>');
    expect(toolbar).toContain('md:inline-flex lg:max-w-[180px]');
    expect(toolbar).not.toContain('hidden xl:inline-flex');
    // Mobile: sample select + brand hidden, short search label.
    expect(toolbar).toContain('sm:hidden">{hasBoard ? \'Search…\'');
  });

  it('no Local/Offline pill: share hash carries board identifiers', () => {
    // Verified in urlState: net names, layer ids and selection ride
    // in the hash (unless redacted), so a "no board data" trust pill
    // would be false. The Share tooltip states this accurately.
    const hash = encodeViewStateHash({
      highlightedNets: [{ netId: 'net/GND', color: '#ff0000' }],
      selectionId: 'cmp/U1',
      hiddenLayerIds: ['L1'],
    });
    expect(hash).toContain('nets=');
    expect(hash).toContain('sel=');
    const toolbar = src('../components/TopToolbar.tsx');
    expect(toolbar).not.toContain('Local · Offline');
    expect(toolbar).not.toContain('Local·Offline');
    expect(toolbar).toContain('board file itself is never embedded');
  });

  it('drawer closed pre-load; auto-open >640, closed <=640', () => {
    expect(drawerOpenOnLoad(390)).toBe(false);
    expect(drawerOpenOnLoad(640)).toBe(false);
    expect(drawerOpenOnLoad(641)).toBe(true);
    expect(drawerOpenOnLoad(1440)).toBe(true);
    const store = src('../state/viewerStore.ts');
    expect(store).toContain('sidebarOpen: false,');
  });

  it('review unstarted: fresh/persisted-empty vs existing state', () => {
    const fresh = createReviewSession({ boardName: 'b', boardKey: 'k' });
    expect(isReviewStarted(fresh)).toBe(false);
    // Answered checklist item starts it.
    const answered = updateChecklistItem(
      fresh, fresh.checklist[0].id, { status: 'pass' }, 'rev',
    );
    expect(isReviewStarted(answered)).toBe(true);
    // Persisted session with a finding counts as started.
    const withFinding = {
      ...fresh,
      findings: [{ id: 'f1' } as never],
    };
    expect(isReviewStarted(withFinding)).toBe(true);
    // System-generated pending auto-findings do not start a review.
    const auto = ingestAutoFindings(fresh, [{
      source: 'drc', title: 'Clearance', severity: 'major',
      category: 'drc', evidence: [],
    }]);
    expect(auto.added).toBe(1);
    expect(isReviewStarted(auto.session)).toBe(false);
    const panel = src('../plugins/review/ReviewPanel.tsx');
    expect(panel).toContain('Review not started');
    expect(panel).toContain('data-testid="review-start-checklist-btn"');
    expect(panel).toContain('Start checklist');
  });

  it('dock single-row, help inside right end, chips overflow', () => {
    const dock = src('../components/ViewportDock.tsx');
    expect(dock).toContain('flex-nowrap items-center justify-start gap-0.5 overflow-x-auto');
    expect(dock).toContain('ml-auto');
    expect(dock.indexOf('id="viewportHelpBtn"'))
      .toBeGreaterThan(dock.indexOf('id="clearVisualsBtn"'));
    expect(dock).toContain('max-w-[96vw] flex-nowrap');
  });

  it('mobile inspector bottom sheet + first-run hint + reduced motion', () => {
    const inspector = src('../components/WorkspaceInspector.tsx');
    expect(inspector).toContain('data-testid="inspector-sheet-backdrop"');
    expect(inspector).toContain('h-[62vh]');
    expect(inspector).toContain("e.key === 'Escape'");
    const app = src('../App.tsx');
    expect(app).toContain('data-testid="first-run-hint"');
    expect(app).toContain('Drag orbit · Right-drag pan · Click inspect · Ctrl+K');
    expect(app).toContain('APP_STORAGE_KEYS.firstRunHint');
    // Hint stacks inside the dock flex-col (no absolute bottom-20
    // collision with the mode-chip strip above the dock).
    expect(app).not.toContain('bottom-20 left-1/2');
    expect(app.indexOf('data-testid="first-run-hint"'))
      .toBeGreaterThan(app.indexOf('Bottom-center Viewport Dock'));
    const css = src('../index.css');
    expect(css).toContain('prefers-reduced-motion');
    expect(css).toContain(':focus-visible');
  });

  it('touched components have no sub-11px text', () => {
    for (const rel of [
      '../components/TopToolbar.tsx',
      '../components/ViewportDock.tsx',
      '../components/WorkspaceInspector.tsx',
      '../components/ElementDetailsCard.tsx',
      '../plugins/bom/BomCrossProbePanel.tsx',
      '../plugins/bom/WhatIfScenarioControls.tsx',
    ]) {
      const text = src(rel);
      expect(text, rel).not.toMatch(/text-\[(?:9|10)px\]/);
    }
  });
});

import { selectTopFootprints } from '../components/BoardMiniMapHud';
import {
  buildConnectorEdgeGeometry,
  buildProceduralPackageGeometry,
  classifyPackage,
  isTallConnector,
} from '../plugins/models/proceduralPackages';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';

describe('Batch 2C minimap footprints', () => {
  const geometry = {
    components: [
      { refDes: 'U1', part: '', packageRef: 'BIG', layerRef: 'F.Cu', side: 'TOP', mountType: 'SMT', heightMm: 1, x: 10, y: 10, rotationDeg: 0 },
      { refDes: 'J1', part: '', packageRef: 'USB', layerRef: 'F.Cu', side: 'TOP', mountType: 'SMT', heightMm: 3.2, x: 20, y: 5, rotationDeg: 90 },
      { refDes: 'R1', part: '', packageRef: 'SMALL', layerRef: 'F.Cu', side: 'TOP', mountType: 'SMT', heightMm: 0.4, x: 5, y: 5, rotationDeg: 0 },
      ...Array.from({ length: 150 }, (_, i) => ({
        refDes: `C${i}`, part: '', packageRef: 'SMALL', layerRef: 'F.Cu',
        side: 'TOP' as const, mountType: 'SMT', heightMm: 0.4,
        x: i, y: 30, rotationDeg: 0,
      })),
    ],
    packages: [
      { name: 'BIG', heightMm: 1, outlineBoundsMm: { minX: -5, minY: -5, maxX: 5, maxY: 5 }, assemblyBoundsMm: null, pins: [] },
      { name: 'USB', heightMm: 3.2, outlineBoundsMm: { minX: -4.5, minY: -3.7, maxX: 4.5, maxY: 3.7 }, assemblyBoundsMm: null, pins: [] },
      { name: 'SMALL', heightMm: 0.4, outlineBoundsMm: { minX: -0.5, minY: -0.25, maxX: 0.5, maxY: 0.25 }, assemblyBoundsMm: null, pins: [] },
    ],
    pads: [],
  } as unknown as IpcBoardGeometry;

  it('top 120 largest, sorted by area, rotation applied', () => {
    const top = selectTopFootprints(geometry, 120);
    expect(top).toHaveLength(120);
    expect(top[0].refDes).toBe('U1');
    expect(top[0].areaMm2).toBe(100);
    expect(top[1].refDes).toBe('J1');
    // J1 rotated 90deg: x extent becomes the package Y extent.
    const xs = top[1].pointsMm.map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(7.4, 5);
    expect(selectTopFootprints(null)).toEqual([]);
  });

  it('minimap: axes, dims, theme palettes, throttle, collapse kept', () => {
    const hud = src('../components/BoardMiniMapHud.tsx');
    expect(hud).toContain('+X→');
    expect(hud).toContain('+Y↑');
    expect(hud).toContain('x={SVG_W - 3} y={12} textAnchor="end"');
    expect(hud).toContain('mm');
    expect(hud).toContain("themeMode === 'light'");
    expect(hud).toContain('data-testid="minimap-footprint"');
    expect(hud).toContain('selectTopFootprints(ipcGeometry, 120)');
    expect(hud).toContain('window.setInterval(sample, 200)');
    expect(hud).toContain('data-testid="board-minimap-toggle"');
    expect(hud).toContain('onPanToWorldXZ');
  });
});

describe('Batch 2C tall dark connectors', () => {
  it('gunmetal matte body, edge lines, recess + indicator, X-Ray safe', () => {
    const spec = classifyPackage(
      'USB_C_Receptacle_HRO_TYPE-C-31-M-12', 'Connector_USB', 'J1', 16,
      { x: 9, y: 7.4, z: 3.2 },
    );
    // Force the tall-connector path regardless of classifier height.
    const tall = { ...spec, family: 'header' as const, bodyZmm: Math.max(spec.bodyZmm, 3.2) };
    expect(isTallConnector(tall)).toBe(true);
    const model = buildProceduralPackageGeometry(tall);
    const materials = model.parts.map(
      (part) => part.material as unknown as {
        color: { getHexString: () => string };
        roughness: number; metalness: number;
        transparent: boolean; depthWrite: boolean;
      },
    );
    const gunmetal = materials.find((m) => m.color.getHexString() === '2f353d');
    expect(gunmetal).toBeDefined();
    expect(gunmetal!.roughness).toBeGreaterThanOrEqual(0.65);
    // Recess (near-black) + indicator (green) parts exist.
    expect(materials.some((m) => m.color.getHexString() === '0b0e13')).toBe(true);
    expect(materials.some((m) => m.color.getHexString() === '22c55e')).toBe(true);
    // Edge-highlight part (slate) exists; every part is opaque with
    // depthWrite on so the viewer X-Ray variant applies uniformly.
    expect(materials.some((m) => m.color.getHexString() === '94a3b8')).toBe(true);
    for (const m of materials) {
      expect(m.transparent).toBe(false);
      expect(m.depthWrite).toBe(true);
    }
    for (const part of model.parts) {
      (part.geometry as { dispose: () => void }).dispose();
    }
  });

  it('edge geometry built from EdgesGeometry and disposed properly', () => {
    const spec = classifyPackage('PinHeader_1x08', 'CONN', 'J1', 8);
    const tall = { ...spec, family: 'header' as const, bodyZmm: 8.5 };
    const edges = buildConnectorEdgeGeometry(tall);
    expect(edges).not.toBeNull();
    expect(edges!.getAttribute('position').count).toBeGreaterThan(0);
    let disposed = false;
    edges!.addEventListener('dispose', () => { disposed = true; });
    edges!.dispose();
    expect(disposed).toBe(true);
    // Short headers get no edge treatment.
    expect(buildConnectorEdgeGeometry({ ...tall, bodyZmm: 1 })).toBeNull();
    const text = src('../plugins/models/proceduralPackages.ts');
    expect(text).toContain('new EdgesGeometry(box, 30)');
    expect(text).toContain('edges.dispose()');
    expect(text).toContain('box.dispose()');
    expect(text).toContain('for (const seg of segments) seg.dispose();');
  });

  it('silkscreen labels surfaced once in Ctrl+K', () => {
    const entries = src('../hooks/useCommandPaletteEntries.ts');
    expect(entries.match(/act:silkscreen-labels/g)).toHaveLength(1);
    expect(entries).toContain('Toggle Silkscreen Labels');
    expect(entries).toContain('setSilkscreenLabelsVisible(next)');
  });
});
