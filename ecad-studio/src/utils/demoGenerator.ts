import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import type { BomParseResult } from '../types/ecad';
import { parseBomMatrix } from './bomParser';

export interface DemoPackage {
  bom: BomParseResult;
  schematicBytes: Uint8Array;
  schematicFileName: string;
  pbaBytes: Uint8Array;
  pbaFileName: string;
}

const DEMO_BOM_MATRIX: unknown[][] = [
  ['AVIONICS TELEMETRY CONTROLLER — PARTS LIST (REV C)'],
  ['CAGE: 1A2B3', '', 'DWG: 884201-101', '', 'CLASS: MIL-PRF-38535 / IPC-6012 CLASS 3'],
  [],
  ['Find No', 'RefDes', 'Part Number', 'Description', 'Qty', 'Manufacturer'],
  ['1', 'U1', '5962-8957201EA', 'QUAD OP-AMP RAD-HARD (LM124AQML)', '1', 'TI'],
  ['2', 'U2', '5962-9951701QXC', 'FPGA TELEMETRY CONTROLLER 128-PQFP', '1', 'Microchip'],
  ['3', 'U3', '5962-8778201YA', 'LDO VOLTAGE REGULATOR 3.3V 1.5A', '1', 'ADI'],
  ['4', 'R101-105', 'M55342K06B10K0P', 'RES CHIP 10.0K OHM 1% 0805', '5', 'Vishay'],
  ['5', 'R106, R107', 'M55342K06B4K99P', 'RES CHIP 4.99K OHM 1% 0805', '2', 'Vishay'],
  ['6', 'C10-C15', 'CDR32BP104BKUS', 'CAP CER 0.1UF 50V X7R 1206', '6', 'KEMET'],
  ['7', 'C20, C21', 'M39003/01-6004', 'CAP TANT 22UF 25V CSR13', '2', 'AVX'],
  ['8', 'Q1, Q2', 'JANTX2N2222A', 'TRANSISTOR NPN SWITCHING TO-18', '2', 'Microsemi'],
  ['9', 'CR1, CR2', 'JANTX1N5811', 'DIODE SCHOTTKY RECTIFIER', '2', 'Microsemi'],
  ['10', 'L1', 'M27/120-04', 'INDUCTOR POWER TOROID 47UH', '1', 'Coilcraft'],
  ['11', 'J1', 'D38999/20WB35PN', 'CONN CIRCULAR MIL-DTL-38999', '1', 'Amphenol'],
  ['12', 'J2', 'M55302/139-01', 'CONN HEADER 20-PIN TEST', '1', 'TE'],
  ['13', 'Y1', 'MIL-PRF-55310/16', 'OSCILLATOR 24.000 MHZ HERMETIC', '1', 'Q-Tech'],
  ['14', 'TP1-TP4', 'M39024/11-01', 'TEST POINT TURRET GOLD', '4', 'Keystone'],
  ['15', 'TP9', 'M39024/11-02', 'SPARE TEST POINT (UNPLACED)', '1', 'Keystone'],
];

async function buildDemoSchematicPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Page 1: Analog Front-End & Quad Op-Amp U1A-U1D + Split-Span R104
  const p1 = doc.addPage([1100, 760]);
  p1.drawRectangle({ x: 20, y: 20, width: 1060, height: 720, borderColor: rgb(0.25, 0.35, 0.5), borderWidth: 1.5 });
  p1.drawText('SCHEMATIC SHEET 1 OF 2 — ANALOG SIGNAL CONDITIONING', { x: 40, y: 715, size: 14, font: bold, color: rgb(0.1, 0.15, 0.25) });

  // Multi-unit op-amp gates U1A..U1D
  const gates = [
    { label: 'U1A', x: 140, y: 560 },
    { label: 'U1B', x: 140, y: 410 },
    { label: 'U1C', x: 430, y: 560 },
    { label: 'U1D', x: 430, y: 410 },
  ];
  for (const g of gates) {
    p1.drawLine({ start: { x: g.x, y: g.y }, end: { x: g.x, y: g.y + 60 }, thickness: 1.5, color: rgb(0.1, 0.2, 0.35) });
    p1.drawLine({ start: { x: g.x, y: g.y + 60 }, end: { x: g.x + 65, y: g.y + 30 }, thickness: 1.5, color: rgb(0.1, 0.2, 0.35) });
    p1.drawLine({ start: { x: g.x + 65, y: g.y + 30 }, end: { x: g.x, y: g.y }, thickness: 1.5, color: rgb(0.1, 0.2, 0.35) });
    p1.drawText(g.label, { x: g.x + 12, y: g.y + 26, size: 11, font: bold, color: rgb(0.05, 0.1, 0.2) });
  }

  // Resistors R101-R107 with intentional split-span R + 104
  p1.drawText('R101', { x: 80, y: 610, size: 10, font: bold });
  p1.drawText('R102', { x: 80, y: 520, size: 10, font: bold });
  p1.drawText('R103', { x: 360, y: 610, size: 10, font: bold });
  // Split-span test case ("R" and "104" as adjacent spans)
  p1.drawText('R', { x: 360, y: 520, size: 10, font: bold });
  p1.drawText('104', { x: 368, y: 520, size: 10, font: bold });
  p1.drawText('R105', { x: 360, y: 360, size: 10, font: bold });
  p1.drawText('R106', { x: 560, y: 590, size: 10, font: bold });
  p1.drawText('R107', { x: 560, y: 440, size: 10, font: bold });

  // Bypass Caps C10-C13 + C20 + Q1 + CR1 + J1 + TP1-TP2
  p1.drawText('C10', { x: 250, y: 630, size: 10, font: bold });
  p1.drawText('C11', { x: 250, y: 480, size: 10, font: bold });
  p1.drawText('C12', { x: 540, y: 630, size: 10, font: bold });
  p1.drawText('C13', { x: 540, y: 480, size: 10, font: bold });
  p1.drawText('C20', { x: 690, y: 590, size: 10, font: bold });
  p1.drawText('Q1', { x: 760, y: 520, size: 10, font: bold });
  p1.drawText('CR1', { x: 840, y: 520, size: 10, font: bold });
  p1.drawText('J1', { x: 60, y: 260, size: 11, font: bold });
  p1.drawText('TP1', { x: 280, y: 260, size: 10, font: bold });
  p1.drawText('TP2', { x: 360, y: 260, size: 10, font: bold });
  // Orphan RefDes not in BOM (for Audit Report test)
  p1.drawText('R999', { x: 640, y: 260, size: 10, font: bold });
  p1.drawText('+3.3V', { x: 245, y: 675, size: 9.5, font: bold });
  p1.drawText('GND', { x: 245, y: 330, size: 9.5, font: bold });
  p1.drawText('SPI_MOSI', { x: 760, y: 635, size: 9.5, font: bold });

  // Title block bottom-right (exclusion zone test: mentions U1 & C10 inside title block)
  p1.drawRectangle({ x: 740, y: 25, width: 335, height: 100, borderColor: rgb(0.3, 0.3, 0.4), borderWidth: 1 });
  p1.drawText('TITLE: TELEMETRY CTRL SCHEMATIC (U1 C10 REF)', { x: 752, y: 90, size: 9, font });
  p1.drawText('DWG NO: 884201-101  REV C', { x: 752, y: 55, size: 9, font });

  // Page 2: FPGA U2, LDO U3, Clock Y1, C14-C15, C21, L1, Q2, CR2, J2, TP3-TP4
  const p2 = doc.addPage([1100, 760]);
  p2.drawRectangle({ x: 20, y: 20, width: 1060, height: 720, borderColor: rgb(0.25, 0.35, 0.5), borderWidth: 1.5 });
  p2.drawText('SCHEMATIC SHEET 2 OF 2 — FPGA TELEMETRY & POWER', { x: 40, y: 715, size: 14, font: bold, color: rgb(0.1, 0.15, 0.25) });
  p2.drawRectangle({ x: 380, y: 310, width: 220, height: 200, borderColor: rgb(0.15, 0.3, 0.5), borderWidth: 1.5 });
  p2.drawText('U2', { x: 478, y: 405, size: 16, font: bold });
  p2.drawRectangle({ x: 140, y: 470, width: 120, height: 80, borderColor: rgb(0.15, 0.3, 0.5), borderWidth: 1.2 });
  p2.drawText('U3', { x: 190, y: 505, size: 13, font: bold });
  p2.drawText('Y1', { x: 280, y: 340, size: 11, font: bold });
  p2.drawText('C14', { x: 140, y: 380, size: 10, font: bold });
  p2.drawText('C15', { x: 210, y: 380, size: 10, font: bold });
  p2.drawText('C21', { x: 140, y: 590, size: 10, font: bold });
  p2.drawText('L1', { x: 280, y: 590, size: 10, font: bold });
  p2.drawText('Q2', { x: 700, y: 450, size: 10, font: bold });
  p2.drawText('CR2', { x: 780, y: 450, size: 10, font: bold });
  p2.drawText('J2', { x: 880, y: 360, size: 11, font: bold });
  p2.drawText('TP3', { x: 700, y: 290, size: 10, font: bold });
  p2.drawText('TP4', { x: 780, y: 290, size: 10, font: bold });
  p2.drawText('+3.3V', { x: 185, y: 635, size: 9.5, font: bold });
  p2.drawText('GND', { x: 478, y: 270, size: 9.5, font: bold });
  p2.drawText('CLK_24M', { x: 280, y: 365, size: 9.5, font: bold });
  p2.drawText('SPI_MOSI', { x: 630, y: 405, size: 9.5, font: bold });

  return doc.save();
}

async function buildDemoPbaPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Page 1: PBA Top-Side Assembly View (Silkscreen RefDes + Find Number Balloons + 90°/270° rotated labels)
  const p1 = doc.addPage([1100, 760]);
  p1.drawRectangle({ x: 60, y: 120, width: 920, height: 540, borderColor: rgb(0.1, 0.45, 0.3), borderWidth: 2 });
  p1.drawText('PBA ASSEMBLY DRAWING — TOP SIDE (VIEW A-A)', { x: 40, y: 715, size: 14, font: bold });

  const placements: Array<{ ref: string; fn: string; x: number; y: number; rot?: number }> = [
    { ref: 'U1', fn: '1', x: 180, y: 520 },
    { ref: 'U2', fn: '2', x: 500, y: 420 },
    { ref: 'U3', fn: '3', x: 240, y: 280 },
    { ref: 'R101', fn: '4', x: 130, y: 460 },
    { ref: 'R102', fn: '4', x: 130, y: 420 },
    { ref: 'R103', fn: '4', x: 310, y: 560, rot: 90 },
    { ref: 'R104', fn: '4', x: 350, y: 560, rot: 90 },
    { ref: 'R105', fn: '4', x: 390, y: 560, rot: 270 },
    { ref: 'R106', fn: '5', x: 430, y: 560 },
    { ref: 'R107', fn: '5', x: 470, y: 560 },
    { ref: 'C10', fn: '6', x: 250, y: 540 },
    { ref: 'C11', fn: '6', x: 250, y: 500 },
    { ref: 'C12', fn: '6', x: 460, y: 340, rot: 90 },
    { ref: 'C13', fn: '6', x: 520, y: 340, rot: 90 },
    { ref: 'C14', fn: '6', x: 580, y: 340 },
    { ref: 'C15', fn: '6', x: 640, y: 340 },
    { ref: 'C20', fn: '7', x: 300, y: 240 },
    { ref: 'C21', fn: '7', x: 360, y: 240 },
    { ref: 'Q1', fn: '8', x: 720, y: 500 },
    { ref: 'Q2', fn: '8', x: 780, y: 500 },
    { ref: 'CR1', fn: '9', x: 720, y: 430 },
    { ref: 'CR2', fn: '9', x: 780, y: 430 },
    { ref: 'L1', fn: '10', x: 160, y: 220 },
    { ref: 'J1', fn: '11', x: 90, y: 360 },
    { ref: 'J2', fn: '12', x: 890, y: 360 },
    { ref: 'Y1', fn: '13', x: 440, y: 480 },
    { ref: 'TP1', fn: '14', x: 640, y: 210 },
    { ref: 'TP2', fn: '14', x: 690, y: 210 },
    { ref: 'TP3', fn: '14', x: 740, y: 210 },
    { ref: 'TP4', fn: '14', x: 790, y: 210 },
  ];

  for (const pl of placements) {
    p1.drawRectangle({ x: pl.x - 16, y: pl.y - 12, width: 52, height: 28, borderColor: rgb(0.3, 0.5, 0.7), borderWidth: 0.9 });
    p1.drawText(pl.ref, {
      x: pl.x,
      y: pl.y,
      size: 10,
      font: bold,
      rotate: pl.rot ? degrees(pl.rot) : undefined,
    });
    // Find Number balloon next to component
    p1.drawCircle({ x: pl.x + 38, y: pl.y + 18, size: 10, borderColor: rgb(0.8, 0.35, 0.1), borderWidth: 1 });
    p1.drawText(pl.fn, { x: pl.x + 34, y: pl.y + 14, size: 8.5, font });
  }

  // Page 2: PBA Detail View B (multi-instance stepping for U1, U2, R104, C12)
  const p2 = doc.addPage([1100, 760]);
  p2.drawText('PBA DETAIL VIEW B — CONFORMAL COATING & TORQUE CALLOUTS', { x: 40, y: 715, size: 14, font: bold });
  p2.drawRectangle({ x: 180, y: 260, width: 700, height: 340, borderColor: rgb(0.2, 0.4, 0.6), borderWidth: 1.4 });
  p2.drawText('U1', { x: 260, y: 460, size: 12, font: bold });
  p2.drawText('R104', { x: 410, y: 460, size: 12, font: bold });
  p2.drawText('C12', { x: 560, y: 460, size: 12, font: bold });
  p2.drawText('U2', { x: 710, y: 460, size: 12, font: bold });

  return doc.save();
}

export async function generateDemoPackage(): Promise<DemoPackage> {
  const bom = parseBomMatrix(DEMO_BOM_MATRIX, 'Avionics_Telemetry_BOM_RevC.xlsx');
  const [schematicBytes, pbaBytes] = await Promise.all([
    buildDemoSchematicPdf(),
    buildDemoPbaPdf(),
  ]);
  return {
    bom,
    schematicBytes,
    schematicFileName: 'Telemetry_Controller_Schematic_RevC.pdf',
    pbaBytes,
    pbaFileName: 'Telemetry_Controller_PBA_Assembly_RevC.pdf',
  };
}

/**
 * Builds a realistic Rev B baseline PDF for Visual Diff (Onion-Skin / Blink)
 * with shifted R104, legacy C99, and moved keep-out/silkscreen outlines.
 */
export async function buildDemoComparePdf(docType: 'schematic' | 'pba'): Promise<Uint8Array> {
  const bytes = docType === 'schematic' ? await buildDemoSchematicPdf() : await buildDemoPbaPdf();
  const doc = await PDFDocument.load(bytes);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const p1 = doc.getPage(0);
  p1.drawText('REV B BASELINE OVERLAY', { x: 420, y: 715, size: 12, font: bold, color: rgb(0.85, 0.15, 0.15) });
  p1.drawRectangle({ x: 345, y: 505, width: 70, height: 34, borderColor: rgb(0.85, 0.15, 0.15), borderWidth: 1.8 });
  p1.drawText('C99 (REV B)', { x: 580, y: 260, size: 10, font: bold, color: rgb(0.85, 0.15, 0.15) });
  const p2 = doc.getPage(1);
  if (p2) {
    p2.drawRectangle({ x: 430, y: 420, width: 110, height: 65, borderColor: rgb(0.85, 0.15, 0.15), borderWidth: 1.8 });
  }
  return doc.save();
}
