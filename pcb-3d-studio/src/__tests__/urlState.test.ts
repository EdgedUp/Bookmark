import { describe, expect, it } from 'vitest';
import {
  buildShareableUrl,
  decodeViewStateHash,
  encodeViewStateHash,
  type ShareableViewState,
} from '../utils/urlState';

describe('urlState', () => {
  it('round-trips full shareable view state through URL hash', () => {
    const input: ShareableViewState = {
      sampleId: 'ldo-pcb',
      camera: {
        position: [0.01234, 0.085, 0.04567],
        target: [0.001, 0, -0.002],
      },
      highlightedNets: [
        { netId: 'net/GND', color: '#ffd400' },
        { netId: 'net/+3V3', color: '#38bdf8' },
      ],
      hiddenLayerIds: ['layer/silk-bot'],
      visibleLayerIds: ['layer/in1'],
      xray: true,
      explodeFactor: 0.5,
      clippingPlane: { axis: 'x', position: 0.015, flip: true },
      silkscreenLabelsVisible: true,
      appearance: {
        solderMaskPreset: 'matte-black',
        solderMaskFinish: 'matte',
        solderMaskOpacity: 0.72,
        solderMaskColor: '#1a2b3c',
        padFinish: 'enig',
        silkscreenColor: 'yellow',
        fiberglassWeave: false,
      },
      selectionId: 'comp/U1',
      activeTab: 'drc',
    };

    const hash = encodeViewStateHash(input);
    expect(hash.startsWith('#')).toBe(true);
    expect(hash).toContain('sample=ldo-pcb');
    expect(hash).toContain('exp=50');
    expect(hash).toContain('clip=x%3A0.015%3A1');
    expect(hash).toContain('labels=1');
    expect(hash).toContain('fin=enig');

    const decoded = decodeViewStateHash(hash);
    expect(decoded).toEqual({
      sampleId: 'ldo-pcb',
      camera: {
        position: [0.01234, 0.085, 0.04567],
        target: [0.001, 0, -0.002],
      },
      highlightedNets: [
        { netId: 'net/GND', color: '#ffd400' },
        { netId: 'net/+3V3', color: '#38bdf8' },
      ],
      hiddenLayerIds: ['layer/silk-bot'],
      visibleLayerIds: ['layer/in1'],
      xray: true,
      explodeFactor: 0.5,
      clippingPlane: { axis: 'x', position: 0.015, flip: true },
      silkscreenLabelsVisible: true,
      appearance: {
        solderMaskPreset: 'matte-black',
        solderMaskFinish: 'matte',
        solderMaskOpacity: 0.72,
        solderMaskColor: '#1a2b3c',
        padFinish: 'enig',
        silkscreenColor: 'yellow',
        fiberglassWeave: false,
      },
      selectionId: 'comp/U1',
      activeTab: 'drc',
    });
  });

  it('omits defaults cleanly and builds URLs without duplicating hashes', () => {
    const emptyHash = encodeViewStateHash({
      explodeFactor: 0,
      xray: false,
      activeTab: 'bom',
      appearance: {
        solderMaskPreset: 'original',
        solderMaskFinish: 'glossy',
        solderMaskOpacity: 0.82,
        padFinish: 'original',
        silkscreenColor: 'original',
        fiberglassWeave: true,
      },
    });
    expect(emptyHash).toBe('');

    const url = buildShareableUrl('https://example.com/pcb-3d-viewer/index.html#old=1', {
      sampleId: 'minimal-2layer',
      highlightedNets: [{ netId: 'net/VCC', netName: 'VCC', color: '#ff0000' }],
    });
    expect(url).toContain('https://example.com/pcb-3d-viewer/index.html#');
    expect(url).not.toContain('old=1');
    expect(url.split('#').length).toBe(2);
  });

  it('round-trips rolled camera up and accepts legacy 6-number cam', () => {
    const hash = encodeViewStateHash({
      camera: { position: [0, -0.2, 0], target: [0, 0, 0], up: [0, 0, 1] },
    });
    expect(decodeViewStateHash(hash)?.camera).toEqual({
      position: [0, -0.2, 0], target: [0, 0, 0], up: [0, 0, 1],
    });
    expect(decodeViewStateHash('#cam=0,0.2,0,0,0,0')?.camera).toEqual({
      position: [0, 0.2, 0], target: [0, 0, 0],
    });
  });

  it('handles empty and malformed hashes gracefully', () => {
    expect(decodeViewStateHash('')).toBeNull();
    expect(decodeViewStateHash('#')).toBeNull();
    const malformed = decodeViewStateHash('#cam=1,2,bad&nets=broken&exp=nope&fin=invalid&tab=bogus&mask=foo:bar:10&maskHex=zzzz&light=neon');
    expect(malformed).toEqual({});
  });

  it('round-trips bareBoard and lighting preset while omitting defaults', () => {
    expect(encodeViewStateHash({ bareBoard: false, lighting: 'studio-soft' })).toBe('');
    const hash = encodeViewStateHash({ bareBoard: true, lighting: 'matte-inspection' });
    expect(hash).toContain('bare=1');
    expect(hash).toContain('light=matte-inspection');
    expect(decodeViewStateHash(hash)).toEqual({
      bareBoard: true,
      lighting: 'matte-inspection',
    });
  });

  it('round-trips polarityOverrides and filters invalid keys', () => {
    const hash = encodeViewStateHash({
      polarityOverrides: ['cmp:D1', 'pkg:SOD-123'],
    });
    expect(hash).toContain('pol=');
    expect(decodeViewStateHash(hash)).toEqual({
      polarityOverrides: ['cmp:D1', 'pkg:SOD-123'],
    });
    expect(decodeViewStateHash('#pol=badkey,cmp:D2,pkg:QFP44')).toEqual({
      polarityOverrides: ['cmp:D2', 'pkg:QFP44'],
    });
  });

  it('redacted share omits sample/nets/layer names/selection/polarity and query', () => {
    const url = buildShareableUrl('https://example.com/viewer/?sample=SECRET_SAMPLE&board=SECRET#old=1', {
      redacted: true,
      sampleId: 'SECRET_SAMPLE',
      highlightedNets: [{ netId: 'net/SECRET_NET', netName: 'SECRET_NET', color: '#ff0000' }],
      hiddenLayerIds: ['layer/SECRET_CUSTOM_LAYER'],
      visibleLayerIds: ['layer/OTHER_SECRET'],
      polarityOverrides: ['cmp:U99'],
      selectionId: 'comp/U99',
      xray: true,
    });
    expect(url).not.toContain('SECRET');
    expect(url).not.toContain('U99');
    expect(url).not.toContain('sample=');
    expect(url).not.toContain('hid=');
    expect(url).not.toContain('vis=');
    expect(url).not.toContain('?');
    expect(url).toContain('xray=1');
  });
});
