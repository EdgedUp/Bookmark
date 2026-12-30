import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { ErrorBoundary, isChunkLoadError, scrubErrorMessage } from '../components/ErrorBoundary';
import { registerActiveExportContextProvider } from '../utils/exportGateway';

describe('isChunkLoadError', () => {
  it('detects dynamic-import and chunk load errors across browsers', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/chunk.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/foo.css'))).toBe(true);
    const named = new Error('missing');
    named.name = 'ChunkLoadError';
    expect(isChunkLoadError(named)).toBe(true);
  });

  it('ignores ordinary runtime errors and non-error values', () => {
    expect(isChunkLoadError(new Error('Cannot read properties of null'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
    expect(isChunkLoadError('ordinary message')).toBe(false);
  });
});

describe('ErrorBoundary', () => {
  it('renders children when there is no error', () => {
    const html = renderToStaticMarkup(
      createElement(
        ErrorBoundary,
        { label: 'Inspector panel' },
        createElement('div', null, 'healthy content'),
      ),
    );
    expect(html).toContain('healthy content');
  });

  it('renders panel fallback with Retry for ordinary errors and Reload app for chunk errors', () => {
    const ordinary = new ErrorBoundary({ label: 'DRC panel', variant: 'panel', children: null });
    ordinary.state = { error: new Error('kaboom') };
    const ordinaryHtml = renderToStaticMarkup(ordinary.render() as never);
    expect(ordinaryHtml).toContain('DRC panel encountered an error');
    expect(ordinaryHtml).toContain('kaboom');
    expect(ordinaryHtml).toContain('Retry');
    expect(ordinaryHtml).not.toContain('Reload app');

    const chunk = new ErrorBoundary({ label: 'BOM panel', variant: 'panel', children: null });
    chunk.state = { error: new TypeError('Failed to fetch dynamically imported module') };
    const chunkHtml = renderToStaticMarkup(chunk.render() as never);
    expect(chunkHtml).toContain('BOM panel needs a reload');
    // lazy caches the rejected import: Retry would rethrow, Reload is primary.
    expect(chunkHtml).not.toContain('>Retry<');
    expect(chunkHtml).toContain('Reload app');
  });

  it('renders root recovery UI and silent null fallback appropriately', () => {
    const rootChunk = new ErrorBoundary({ label: 'PCB 3D Viewer', variant: 'root', children: null });
    rootChunk.state = { error: new Error('Unable to preload CSS') };
    const rootHtml = renderToStaticMarkup(rootChunk.render() as never);
    expect(rootHtml).toContain('PCB 3D Viewer needs a reload');
    expect(rootHtml).toContain('Reload viewer');
    expect(rootHtml).not.toContain('Try again');

    const silent = new ErrorBoundary({ label: '3D overlay', variant: 'silent', children: null });
    silent.state = { error: new Error('overlay boom') };
    expect(silent.render()).toBeNull();
  });

  it('overlay variant shows a notice chip with Retry (Reload for chunk errors)', () => {
    const overlay = new ErrorBoundary({ label: 'DRC overlay pins', variant: 'overlay', children: null });
    overlay.state = { error: new Error('pin boom SECRET_NET') };
    const html = renderToStaticMarkup(overlay.render() as never);
    expect(html).toContain('overlay-error-notice');
    expect(html).toContain('DRC overlay pins unavailable');
    expect(html).toContain('Retry');

    const chunk = new ErrorBoundary({ label: 'Rework overlay', variant: 'overlay', children: null });
    chunk.state = { error: new Error('Failed to fetch dynamically imported module') };
    const chunkHtml = renderToStaticMarkup(chunk.render() as never);
    expect(chunkHtml).toContain('Reload app');
    expect(chunkHtml).not.toContain('>Retry<');
  });

  it('scrubs error messages under redaction, passes through otherwise', () => {
    expect(scrubErrorMessage('net SECRET_NET failed')).toBe('net SECRET_NET failed');
    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: 'CUI', forbiddenTokens: ['SECRET_NET', 'U42', 'board-secret.xml'] },
      boardIdentity: { boardName: 'board-secret', sourceSha256: null },
    }));
    try {
      const out = scrubErrorMessage('net SECRET_NET on U42 in "board-secret.xml" sha ' + 'a'.repeat(64));
      expect(out).not.toContain('SECRET_NET');
      expect(out).not.toContain('U42');
      expect(out).not.toContain('board-secret');
      expect(out).not.toContain('a'.repeat(64));
      const panel = new ErrorBoundary({ label: 'DRC panel', variant: 'panel', children: null });
      panel.state = { error: new Error('SECRET_NET exploded') };
      expect(renderToStaticMarkup(panel.render() as never)).not.toContain('SECRET_NET');
    } finally {
      registerActiveExportContextProvider(null);
    }
  });

  it('per-overlay boundaries: no single boundary wraps all SharedOverlayHost overlays or pins', () => {
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    for (const label of ['Removed-part outlines', 'Accessories overlay', 'Rework overlay', 'Copper island overlay', 'Copper path overlay']) {
      expect(app).toContain(`label="${label}" variant="overlay"`);
    }
    expect(app).not.toContain('label="3D overlay"');
    const pins = readFileSync(new URL('../components/ViewportOverlays.tsx', import.meta.url), 'utf8');
    expect(pins).not.toContain('variant="silent"');
    expect(pins).toContain('label="DRC overlay pins" variant="overlay"');
  });

  it('resets captured error when resetKey changes and notifies onError', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onError = vi.fn();
    const boundary = new ErrorBoundary({ label: 'Tab', resetKey: 'bom', onError, children: null });
    const setState = vi.fn();
    boundary.setState = setState;

    const err = new Error('tab failed');
    expect(ErrorBoundary.getDerivedStateFromError(err)).toEqual({ error: err });
    boundary.componentDidCatch(err, { componentStack: '\n  in Tab' });
    expect(onError).toHaveBeenCalledWith(err, { componentStack: '\n  in Tab' });

    boundary.state = { error: err };
    boundary.props = { label: 'Tab', resetKey: 'drc', onError, children: null };
    boundary.componentDidUpdate({ label: 'Tab', resetKey: 'bom', onError, children: null });
    expect(setState).toHaveBeenCalledWith({ error: null });

    errSpy.mockRestore();
  });
});
