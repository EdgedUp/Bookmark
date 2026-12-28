import { describe, expect, it } from 'vitest';
import {
  isRecognizedIpcUnit,
  parseIpcUnit,
  type IpcUnit,
} from '../core/ipcUnits';

// Every recognized spelling, grouped by canonical unit. parseIpcUnit and
// isRecognizedIpcUnit both derive from the single normalized lookup map,
// so each spelling must parse to its unit AND report recognized — with a
// fallback that differs from the expected unit, so a fallback leak (an
// unrecognized spelling silently returning the fallback) cannot pass.
const SPELLINGS: ReadonlyArray<readonly [IpcUnit, readonly string[]]> = [
  ['INCH', ['INCH', 'INCHES', 'IN']],
  ['MICRON', [
    'MICRON', 'MICRONS',
    'MICROMETER', 'MICROMETERS',
    'MICROMETRE', 'MICROMETRES',
    'UM',
    'µm', // U+00B5 MICRO SIGN + m
    'µM', // U+00B5 MICRO SIGN + M
    'ΜM', // U+039C GREEK CAPITAL MU + M
    'μm', // U+03BC GREEK SMALL MU + m
    'Μm', // U+039C + m
  ]],
  ['MIL', ['MIL', 'MILS', 'THOU', 'THOUS']],
  ['CENTIMETER', ['CM', 'CENTIMETER', 'CENTIMETERS', 'CENTIMETRE', 'CENTIMETRES']],
  ['METER', ['M', 'METER', 'METERS', 'METRE', 'METRES']],
  ['MILLIMETER', ['MM', 'MILLIMETER', 'MILLIMETERS', 'MILLIMETRE', 'MILLIMETRES']],
];

describe('ipcUnits single normalized lookup', () => {
  it('parses and recognizes every spelling', () => {
    for (const [unit, spellings] of SPELLINGS) {
      const fallback: IpcUnit = unit === 'INCH' ? 'MILLIMETER' : 'INCH';
      for (const spelling of spellings) {
        expect(parseIpcUnit(spelling, fallback), spelling).toBe(unit);
        expect(isRecognizedIpcUnit(spelling), spelling).toBe(true);
        // Case and surrounding whitespace normalize away.
        expect(parseIpcUnit(`  ${spelling.toLowerCase()} `, fallback), spelling).toBe(unit);
        expect(isRecognizedIpcUnit(` ${spelling.toLowerCase()} `), spelling).toBe(true);
        expect(parseIpcUnit(spelling.toUpperCase(), fallback), spelling).toBe(unit);
        expect(isRecognizedIpcUnit(spelling.toUpperCase()), spelling).toBe(true);
      }
    }
  });

  it('keeps the fallback distinct from recognized spellings', () => {
    // A recognized MILLIMETER spelling wins over a non-millimeter fallback;
    // only genuinely unrecognized input falls back.
    expect(parseIpcUnit('MM', 'INCH')).toBe('MILLIMETER');
    expect(parseIpcUnit('MILLIMETERS', 'MICRON')).toBe('MILLIMETER');
    expect(parseIpcUnit('FURLONG', 'INCH')).toBe('INCH');
    expect(parseIpcUnit('FURLONG')).toBe('MILLIMETER');
    expect(parseIpcUnit('', 'MIL')).toBe('MIL');
    expect(parseIpcUnit('   ', 'MIL')).toBe('MIL');
    expect(parseIpcUnit(undefined, 'CENTIMETER')).toBe('CENTIMETER');
    expect(parseIpcUnit(null, 'METER')).toBe('METER');
    expect(parseIpcUnit(undefined)).toBe('MILLIMETER');
  });

  it('does not recognize near-miss spellings', () => {
    for (const raw of ['', '   ', 'FURLONG', 'MMS', 'INCHX', 'MICRO', 'µ', 'Μ', 'THOUX', 'CENTI', 'METERSX']) {
      expect(isRecognizedIpcUnit(raw), raw).toBe(false);
      expect(parseIpcUnit(raw, 'INCH'), raw).toBe('INCH');
    }
    expect(isRecognizedIpcUnit(undefined)).toBe(false);
    expect(isRecognizedIpcUnit(null)).toBe(false);
  });
});
