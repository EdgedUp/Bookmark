import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, isChunkLoadError } from '../components/ErrorBoundary';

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
    expect(chunkHtml).toContain('Retry');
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
