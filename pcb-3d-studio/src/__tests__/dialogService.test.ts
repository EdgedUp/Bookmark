import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  getCurrentDialog,
  hasDialogHost,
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
  it('resolves safely to false/null when no ConfirmDialogHost is mounted', async () => {
    expect(hasDialogHost()).toBe(false);
    expect(await requestConfirm('Proceed?')).toBe(false);
    expect(await requestPrompt('Reason?')).toBeNull();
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

  it('has zero remaining native window.confirm/window.prompt/window.alert calls in source', () => {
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
            if (/\bwindow\.(confirm|prompt|alert)\s*\(/.test(line)) {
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
