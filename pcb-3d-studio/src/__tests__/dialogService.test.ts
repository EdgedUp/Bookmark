import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  getCurrentDialog,
  hasDialogHost,
  isDialogOpen,
  registerDialogHost,
  requestConfirm,
  requestPrompt,
  resetDialogQueue,
  resolveCurrentDialog,
  subscribeDialog,
} from '../utils/dialogService';

afterEach(() => {
  resetDialogQueue();
});

describe('dialogService', () => {
  it('queues requests made before the host mounts and shows them on register', async () => {
    expect(hasDialogHost()).toBe(false);
    const pending = requestConfirm('Proceed?');
    expect(isDialogOpen()).toBe(true);
    const unregister = registerDialogHost();
    try {
      expect(getCurrentDialog()?.message).toBe('Proceed?');
      resolveCurrentDialog(true);
      expect(await pending).toBe(true);
    } finally {
      unregister();
    }
  });

  it('cancels queued dialogs when the last host unregisters (no hanging promises)', async () => {
    const unregister = registerDialogHost();
    const c = requestConfirm({ title: 'Danger', message: 'Delete?', tone: 'danger' });
    const p = requestPrompt('Reason?');
    unregister();
    expect(await c).toBe(false);
    expect(await p).toBeNull();
    expect(getCurrentDialog()).toBeNull();
    expect(isDialogOpen()).toBe(false);
    // Double-unregister is a no-op and does not eat a later host.
    const unregister2 = registerDialogHost();
    unregister();
    expect(hasDialogHost()).toBe(true);
    unregister2();
  });

  it('queues confirm and prompt dialogs in FIFO order without clobbering', async () => {
    const unregister = registerDialogHost();
    const seen: string[] = [];
    const unsubscribe = subscribeDialog((d) => {
      if (d) seen.push(`${d.kind}:${d.title}`);
    });
    try {
      const p1 = requestConfirm({ title: 'First', message: 'Confirm one', tone: 'danger' });
      const p2 = requestPrompt({ title: 'Second', message: 'Enter reason', initialValue: 'ECO-1' });
      const p3 = requestConfirm({ title: 'Third', message: 'Confirm two' });

      expect(getCurrentDialog()?.title).toBe('First');
      resolveCurrentDialog(true);
      expect(await p1).toBe(true);

      expect(getCurrentDialog()?.title).toBe('Second');
      expect(getCurrentDialog()?.kind).toBe('prompt');
      resolveCurrentDialog('ECO-42');
      expect(await p2).toBe('ECO-42');

      expect(getCurrentDialog()?.title).toBe('Third');
      resolveCurrentDialog(false);
      expect(await p3).toBe(false);

      expect(getCurrentDialog()).toBeNull();
      expect(seen).toEqual(['confirm:First', 'prompt:Second', 'confirm:Third']);
    } finally {
      unsubscribe();
      unregister();
    }
  });

  it('cancels all queued dialogs on resetDialogQueue', async () => {
    const unregister = registerDialogHost();
    try {
      const c = requestConfirm('One?');
      const p = requestPrompt('Two?');
      resetDialogQueue();
      expect(await c).toBe(false);
      expect(await p).toBeNull();
      expect(getCurrentDialog()).toBeNull();
    } finally {
      unregister();
    }
  });

  it('has zero remaining native confirm/prompt/alert calls (window.* or bare) in source', () => {
    const srcRoot = path.resolve(__dirname, '..');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === '__tests__') continue;
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          text.split(/\r?\n/).forEach((line, idx) => {
            const trimmed = line.trim();
            if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
            if (/\bwindow\.(confirm|prompt|alert)\s*\(/.test(line) || /(?<![\w$.])(confirm|prompt|alert)\s*\(/.test(line)) {
              hits.push(`${path.relative(srcRoot, full).replace(/\\/g, '/')}:${idx + 1}`);
            }
          });
        }
      }
    };
    walk(srcRoot);
    expect(hits).toEqual([]);
  });

  it('keeps analysisCacheStore free of runtime imports from heavy analysis engines', () => {
    const storePath = path.resolve(__dirname, '../core/analysisCacheStore.ts');
    const text = fs.readFileSync(storePath, 'utf8');
    const runtimeImportLines = text
      .split(/\r?\n/)
      .filter((line) => /^\s*import\s+/.test(line) && !/^\s*import\s+type\s+/.test(line));
    for (const line of runtimeImportLines) {
      expect(line).not.toMatch(/connectivity\/connectivity|core\/conformance'|ipcStackupSanitizer'|ipc2581Compatibility'/);
    }
  });
});

describe('ConfirmDialogHost wiring', () => {
  const host = fs.readFileSync(
    path.resolve(__dirname, '../components/ConfirmDialogHost.tsx'),
    'utf8',
  );

  it('autofocuses Cancel for danger confirms, Confirm otherwise', () => {
    expect(host).toMatch(/dialog\.tone === 'danger'[\s\S]{0,200}cancelBtnRef\.current\?\.focus/);
    expect(host).toContain('confirmBtnRef.current?.focus');
    expect(host).toContain('data-testid="confirm-dialog-cancel"');
  });

  it('scrubs title/message through the redaction scrubber', () => {
    expect(host).toContain('scrubErrorMessage(dialog.title)');
    expect(host).toContain('scrubErrorMessage(dialog.message)');
  });

  it('capture-stops keydown and drop while open (true modality)', () => {
    expect(host).toContain("window.addEventListener('keydown', onKeyDown, true)");
    expect(host).toContain("window.addEventListener('drop', onDrag, true)");
    expect(host).toContain("window.addEventListener('dragover', onDrag, true)");
  });

  it('shortcut, undo, and drop handlers also guard on isDialogOpen', () => {
    const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
    expect(read('../hooks/useBoardKeyboardShortcuts.ts')).toContain('isDialogOpen()');
    const app = read('../App.tsx');
    expect(app.match(/isDialogOpen\(\)/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it('async dialog callers recheck board SHA after awaiting', () => {
    const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
    for (const rel of [
      '../hooks/useUserAccessories.ts',
      '../plugins/annotations/AnnotationsPanel.tsx',
      '../plugins/bom/BomCrossProbePanel.tsx',
      '../plugins/rework/ReworkExportTab.tsx',
      '../plugins/rework/ReworkPanel.tsx',
      '../plugins/review/ReviewPanel.tsx',
    ]) {
      expect(read(rel), rel).toMatch(/boardChanged\(\)|boardShaAtStart/);
    }
  });
});
