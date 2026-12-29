import { describe, expect, it } from 'vitest';
import type {
  IpcBoardGeometry, IpcPadFeature, IpcPolygonFeature,
} from '../core/ipcGeometryParser';
import {
  buildCopperPathGraph, queryPinToPin,
} from '../plugins/signals/copperPathGraph';
import {
  routePourGrid, POUR_GRID_MAX_CELLS, POUR_GRID_MAX_PASSES,
  type PourGridPolygon,
} from '../plugins/signals/pourGridRouter';

function geom(partial: Partial<IpcBoardGeometry>): IpcBoardGeometry {
  return {
    unit: 'MILLIMETER',
    conductorLayers: ['TOP', 'BOTTOM'],
    layerSides: { TOP: 'TOP', BOTTOM: 'BOTTOM' },
    profileOutline: [],
    boardBoundsMm: null,
    traces: [], pads: [], holes: [], polygons: [],
    components: [], packages: [], netPins: {},
    ...partial,
  };
}

function pad(partial: Partial<IpcPadFeature>): IpcPadFeature {
  return {
    layerName: 'TOP', net: 'GND', x: 0, y: 0,
    widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6,
    ...partial,
  };
}

/** Rectangle ring with subdivided long edges (many waypoint vertices,
 *  like a circle/anti-pad expanded to polygon points by an exporter). */
function subdividedRect(
  x1: number, y1: number, x2: number, y2: number, step = 2.6,
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  const nx = Math.max(1, Math.round((x2 - x1) / step));
  for (let i = 0; i <= nx; i++) pts.push({ x: x1 + ((x2 - x1) * i) / nx, y: y1 });
  pts.push({ x: x2, y: y2 });
  for (let i = nx - 1; i >= 0; i--) pts.push({ x: x1 + ((x2 - x1) * i) / nx, y: y2 });
  return pts;
}

function rectPoly(
  x1: number, y1: number, x2: number, y2: number,
): PourGridPolygon {
  return {
    points: [
      { x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 },
    ],
    minX: x1, minY: y1, maxX: x2, maxY: y2,
  };
}

interface SlotRect { x1: number; y1: number; x2: number; y2: number }

/**
 * Swiss-cheese plane: 160 pads in 10 bands separated by 9 rows of
 * slot anti-pads (126 cutouts) whose only crossings are narrow gaps
 * offset from every pad column, so no straight pad-to-pad hop fits
 * through a gap. Subdivided slot edges exhaust the 768 waypoint cap
 * on the central rows, leaving the outer bands unjoined by straight
 * hops; only grid routing through the gaps joins them.
 */
function swissCheese(gapWidth: number): {
  geometry: IpcBoardGeometry; slots: SlotRect[]; padCount: number;
} {
  const polygons: IpcPolygonFeature[] = [{
    layerName: 'TOP', net: 'GND',
    points: subdividedRect(0, 0, 160, 100, 20),
  }];
  const slots: SlotRect[] = [];
  for (let row = 0; row < 9; row++) {
    const cy = 10 + row * 10;
    // Gaps centred at x = 10, 22, 34, ... (offset from pad columns).
    let x = 0;
    for (let gapCx = 10; gapCx < 160; gapCx += 12) {
      const slot: SlotRect = {
        x1: x, y1: cy - 1.5, x2: gapCx - gapWidth / 2, y2: cy + 1.5,
      };
      slots.push(slot);
      x = gapCx + gapWidth / 2;
    }
    slots.push({ x1: x, y1: cy - 1.5, x2: 160, y2: cy + 1.5 });
  }
  for (const slot of slots) {
    polygons.push({
      layerName: 'TOP', net: '', isHole: true,
      points: subdividedRect(slot.x1, slot.y1, slot.x2, slot.y2, 0.65),
    });
  }
  const pads: IpcPadFeature[] = [];
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 16; c++) {
      pads.push(pad({
        x: 5 + c * 10, y: 5 + r * 10,
        componentRef: `P${r}_${c}`, pin: '1',
      }));
    }
  }
  return {
    geometry: geom({ polygons, pads }),
    slots,
    padCount: pads.length,
  };
}

describe('pourGridRouter via buildCopperPathGraph (production path)', () => {
  it('swiss-cheese dense pour: >150 attachments, >100 anti-pads, grid joins', () => {
    const { geometry, slots, padCount } = swissCheese(1.6);
    expect(padCount).toBeGreaterThan(150);
    expect(slots.length).toBeGreaterThan(100);
    const started = Date.now();
    const graph = buildCopperPathGraph(geometry, 'GND');
    const elapsed = Date.now() - started;
    console.info(`swiss-cheese graph build: ${elapsed} ms, `
      + `nodes=${graph.stats.nodes} edges=${graph.stats.edges}`);
    expect(graph.diagnostics.some((d) => d.includes('waypoints capped'))).toBe(true);
    expect(graph.diagnostics.some((d) => /grid routing at cell 0\.\d+ mm/.test(d))).toBe(true);
    expect(graph.diagnostics.some((d) => d.includes('simplification ratio'))).toBe(true);
    expect(graph.diagnostics.some((d) => d.includes('could not be joined'))).toBe(false);

    const result = queryPinToPin(graph, 'P0_0.1', 'P9_15.1');
    expect(result.found).toBe(true);
    expect(result.confidence).toBe('pour');
    expect(result.estimated).toBe(true);
    expect(result.hops.some((h) => h.viaPour)).toBe(true);
    // No hop segment passes through a slot anti-pad interior.
    let violations = 0;
    for (const hop of result.hops) {
      for (let s = 1; s < 40; s++) {
        const x = hop.from.x + ((hop.to.x - hop.from.x) * s) / 40;
        const y = hop.from.y + ((hop.to.y - hop.from.y) * s) / 40;
        for (const slot of slots) {
          if (x > slot.x1 + 0.001 && x < slot.x2 - 0.001
            && y > slot.y1 + 0.001 && y < slot.y2 - 0.001) violations += 1;
        }
      }
    }
    expect(violations).toBe(0);
  });

  it('true full-width split stays disconnected with grid diagnostic', () => {
    const geometry = geom({
      polygons: [
        {
          layerName: 'TOP', net: 'GND',
          points: subdividedRect(0, 0, 40, 20, 20),
        },
        {
          layerName: 'TOP', net: '', isHole: true,
          points: subdividedRect(19, -1, 21, 21, 20),
        },
      ],
      pads: [
        pad({ x: 5, y: 10, componentRef: 'U1', pin: '1' }),
        pad({ x: 35, y: 10, componentRef: 'U2', pin: '1' }),
      ],
    });
    const graph = buildCopperPathGraph(geometry, 'GND');
    const result = queryPinToPin(graph, 'U1.1', 'U2.1');
    expect(result.found).toBe(false);
    expect(result.confidence).toBe('disconnected');
    expect(graph.diagnostics.some((d) => /grid routing at cell/.test(d))).toBe(true);
    expect(graph.diagnostics.some((d) => d.includes('could not be joined'))).toBe(true);
  });

  it('panelized: foreign-instance cutout does not split this pour', () => {
    const geometry = geom({
      polygons: [
        {
          layerName: 'TOP', net: 'GND', stepInstance: 'board[0,0]',
          points: subdividedRect(0, 0, 40, 20, 20),
        },
        // Full-width split, but belonging to the neighbouring instance.
        {
          layerName: 'TOP', net: '', isHole: true, stepInstance: 'board[1,0]',
          points: subdividedRect(19, -1, 21, 21, 20),
        },
        // Same-instance foreign-net anti-pad still excludes copper.
        {
          layerName: 'TOP', net: 'OTHER', isHole: true, stepInstance: 'board[0,0]',
          points: subdividedRect(28, 8, 32, 12, 20),
        },
      ],
      pads: [
        pad({ x: 5, y: 10, componentRef: 'U1', pin: '1' }),
        pad({ x: 35, y: 10, componentRef: 'U2', pin: '1' }),
      ],
    });
    const graph = buildCopperPathGraph(geometry, 'GND');
    const result = queryPinToPin(graph, 'U1.1', 'U2.1');
    expect(result.found).toBe(true);
    expect(result.confidence).toBe('pour');
    // Hops route around the same-instance anti-pad (x 28..32, y 8..12).
    for (const hop of result.hops) {
      for (let s = 1; s < 40; s++) {
        const x = hop.from.x + ((hop.to.x - hop.from.x) * s) / 40;
        const y = hop.from.y + ((hop.to.y - hop.from.y) * s) / 40;
        expect(x > 28.001 && x < 31.999 && y > 8.001 && y < 11.999).toBe(false);
      }
    }
  });

  it('sub-cell gaps in a dense pour stay disconnected (grid resolution)', () => {
    const { geometry } = swissCheese(0.05);
    const graph = buildCopperPathGraph(geometry, 'GND');
    const across = queryPinToPin(graph, 'P0_0.1', 'P9_15.1');
    expect(across.found).toBe(false);
    expect(across.confidence).toBe('disconnected');
    // Within one band copper still joins.
    expect(queryPinToPin(graph, 'P0_0.1', 'P0_15.1').found).toBe(true);
    expect(graph.diagnostics.some((d) => /grid routing at cell 0\.\d+ mm/.test(d))).toBe(true);
    expect(graph.diagnostics.some((d) => d.includes('could not be joined'))).toBe(true);
  });
});

describe('routePourGrid direct', () => {
  it('concave L pour: path stays inside the L and clear of the wall', () => {
    const pour: PourGridPolygon = {
      points: [
        { x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 20 },
        { x: 20, y: 20 }, { x: 20, y: 60 }, { x: 0, y: 60 },
      ],
      minX: 0, minY: 0, maxX: 60, maxY: 60,
    };
    // Wall across the horizontal arm, gap only near y=17..20.
    const wall = rectPoly(30, -5, 32, 17);
    const result = routePourGrid(pour, [wall], [
      { x: 10, y: 50, group: 0 },
      { x: 50, y: 10, group: 1 },
    ]);
    expect(result.remainingGroups).toBe(1);
    expect(result.paths).toHaveLength(1);
    const pts = result.paths[0].points;
    expect([pts[0], pts[pts.length - 1]]).toEqual(
      expect.arrayContaining([{ x: 10, y: 50 }, { x: 50, y: 10 }]),
    );
    for (let k = 0; k + 1 < pts.length; k++) {
      for (let s = 0; s <= 20; s++) {
        const x = pts[k].x + ((pts[k + 1].x - pts[k].x) * s) / 20;
        const y = pts[k].y + ((pts[k + 1].y - pts[k].y) * s) / 20;
        // Inside the L (never in the missing x>20,y>20 quadrant).
        expect(x <= 20.001 || y <= 20.001).toBe(true);
        expect(x > 30.001 && x < 31.999 && y < 16.999).toBe(false);
      }
    }
    expect(result.simplificationRatio).toBeLessThanOrEqual(1);
  });

  it('sub-cell gap: no path, grid-resolution diagnostic', () => {
    const pour = rectPoly(0, 0, 200, 100);
    const walls = [rectPoly(99, -5, 101, 49.975), rectPoly(99, 50.025, 101, 105)];
    const result = routePourGrid(pour, walls, [
      { x: 50, y: 50, group: 0 },
      { x: 150, y: 50, group: 1 },
    ]);
    expect(result.remainingGroups).toBe(2);
    expect(result.paths).toHaveLength(0);
    expect(result.diagnostics.some((d) => d.includes('grid resolution'))).toBe(true);
    expect(result.maxCellsUsed).toBeLessThanOrEqual(POUR_GRID_MAX_CELLS);
  });

  it('attachment inside an anti-pad cannot snap within 0.5 mm', () => {
    const pour = rectPoly(0, 0, 40, 20);
    const antipad = rectPoly(18, 8, 22, 12);
    const result = routePourGrid(pour, [antipad], [
      { x: 20, y: 10, group: 0 },
      { x: 5, y: 10, group: 1 },
    ]);
    expect(result.remainingGroups).toBe(2);
    expect(result.unsnappedCount).toBe(1);
    expect(result.diagnostics.some((d) => d.includes('could not snap'))).toBe(true);
  });

  it('thin horizontal split on a grid-row boundary: no false short', () => {
    // Full-pour pass on 373x250: cell ~0.597 mm, rows of 250/419.
    // A 0.15 mm split centred exactly on a row boundary sits between
    // the inset erosion bands of both adjacent rows; the row cutout
    // index must span full cell height or the vertical BFS step
    // skips segmentCrossesCutout and bridges the split.
    const pour = rectPoly(0, 0, 373, 250);
    const boundaryY = 210 * (250 / 419);
    const split = rectPoly(-5, boundaryY - 0.075, 378, boundaryY + 0.075);
    const result = routePourGrid(pour, [split], [
      { x: 10, y: 10, group: 0 },
      { x: 363, y: 240, group: 1 },
    ]);
    expect(result.cellMm).toBeCloseTo(0.597, 2);
    expect(result.remainingGroups).toBe(2);
    expect(result.paths).toHaveLength(0);
  });

  it('snap to adjacent cell when centre is 0.597 mm away (rect-edge budget)', () => {
    // Attachment at its (blocked) cell centre: adjacent walkable
    // centre is one full 0.597 mm cell away, beyond the 0.5 mm
    // budget, but the adjacent cell rect edge is ~0.30 mm away.
    // Snap must measure to the rect edge, validating
    // att -> entry and entry -> centre.
    const pour = rectPoly(0, 0, 373, 250);
    const cellW = 373 / 625;
    const attX = 312.5 * cellW; // centre of column 312
    const attY = 209.5 * (250 / 419); // centre of row 209 (=125)
    // Anti-pad inside the attachment cell's inset band (blocks the
    // cell) but not covering the attachment point itself.
    const blocker = rectPoly(attX + 0.10, attY - 0.1, attX + 0.15, attY + 0.1);
    const result = routePourGrid(pour, [blocker], [
      { x: attX, y: attY, group: 0 },
      { x: 363, y: 240, group: 1 },
      { x: 10, y: 10, group: 1 },
    ]);
    expect(result.cellMm).toBeCloseTo(0.597, 2);
    expect(result.unsnappedCount).toBe(0);
    expect(result.remainingGroups).toBe(1);
    // No emitted segment crosses the blocker anti-pad.
    for (const path of result.paths) {
      for (let k = 0; k + 1 < path.points.length; k++) {
        for (let s = 1; s < 20; s++) {
          const x = path.points[k].x
            + ((path.points[k + 1].x - path.points[k].x) * s) / 20;
          const y = path.points[k].y
            + ((path.points[k + 1].y - path.points[k].y) * s) / 20;
          expect(x > attX + 0.101 && x < attX + 0.149
            && y > attY - 0.099 && y < attY + 0.099).toBe(false);
        }
      }
    }
  });

  it('worst case 373x250 mm, 446 anti-pads, full split: bounded', () => {
    const pour = rectPoly(0, 0, 373, 250);
    const cutouts: PourGridPolygon[] = [rectPoly(186, -5, 188, 255)];
    let placed = 0;
    for (let r = 0; r < 20 && placed < 446; r++) {
      for (let c = 0; c < 23 && placed < 446; c++) {
        const cx = 8 + c * 16, cy = 6 + r * 12;
        const pts = Array.from({ length: 8 }, (_, k) => {
          const a = (k * Math.PI) / 4;
          return { x: cx + 0.6 * Math.cos(a), y: cy + 0.6 * Math.sin(a) };
        });
        cutouts.push({
          points: pts, minX: cx - 0.6, minY: cy - 0.6,
          maxX: cx + 0.6, maxY: cy + 0.6,
        });
        placed += 1;
      }
    }
    expect(placed).toBe(446);
    const started = Date.now();
    const result = routePourGrid(pour, cutouts, [
      { x: 10, y: 125, group: 0 },
      { x: 363, y: 125, group: 1 },
    ]);
    const elapsed = Date.now() - started;
    console.info(`373x250/446 worst case: ${elapsed} ms, passes=${result.passes}, `
      + `cell=${result.cellMm.toFixed(3)} mm, maxCells=${result.maxCellsUsed}`);
    expect(result.remainingGroups).toBe(2);
    expect(result.passes).toBeLessThanOrEqual(POUR_GRID_MAX_PASSES);
    expect(result.maxCellsUsed).toBeLessThanOrEqual(POUR_GRID_MAX_CELLS);
    expect(result.maxCellsUsed).toBeGreaterThan(200_000); // finest pass ran
    expect(result.cellMm).toBeCloseTo(0.597, 2);
    expect(elapsed).toBeLessThan(10_000);
  });
});
