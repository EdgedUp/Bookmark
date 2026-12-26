import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Terminal, X } from 'lucide-react';
import type { CommandEntry } from '../../core/pluginTypes';
import { filterAndRankCommands } from './commandIndex';
import { buildSuperCommandPreview, type ParsedSuperCommand } from './commandParser';

export interface CommandPaletteProps {
  open: boolean;
  entries: CommandEntry[];
  onDispatchSuperCommand: (cmd: ParsedSuperCommand) => boolean;
  onClose: () => void;
}

const FILTERS: Array<{ key: CommandEntry['kind'] | 'all'; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'component', label: 'RefDes' },
  { key: 'net', label: 'Nets' },
  { key: 'pin', label: 'Pins' },
  { key: 'layer', label: 'Layers' },
  { key: 'action', label: 'Actions' },
];

export function CommandPalette({
  open,
  entries,
  onDispatchSuperCommand,
  onClose,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<CommandEntry['kind'] | 'all'>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(id);
  }, [open]);

  const isSuperMode = query.trim().startsWith('>');

  const results = useMemo(() => {
    if (isSuperMode) {
      return buildSuperCommandPreview(query, onDispatchSuperCommand);
    }
    return filterAndRankCommands(entries, query, kindFilter, 60);
  }, [entries, isSuperMode, kindFilter, onDispatchSuperCommand, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, kindFilter]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[activeIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, open]);

  if (!open) return null;

  const executeSelected = (idx: number) => {
    const item = results[idx];
    if (!item) return;
    if (isSuperMode && item.id.startsWith('super:tpl:')) {
      // Fill template if incomplete (ends with space), otherwise execute
      if (item.title.endsWith(' ') || ['>focus', '>net', '>isolate', '>hide', '>show', '>copy xy'].includes(item.title)) {
        setQuery(item.title.endsWith(' ') ? item.title : `${item.title} `);
        inputRef.current?.focus();
        return;
      }
    }
    item.execute();
    onClose();
  };

  return (
    <div
      id="pcbCommandPalette"
      role="dialog"
      aria-modal="true"
      aria-label="Unified PCB search and command palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/70 pt-16 px-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center gap-2 border-b border-slate-800 px-3 py-2.5">
          {isSuperMode ? (
            <Terminal className="h-4 w-4 text-amber-400" />
          ) : (
            <Search className="h-4 w-4 text-cyan-400" />
          )}
          <input
            ref={inputRef}
            id="pcbCommandPaletteInput"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                executeSelected(activeIndex);
              }
            }}
            placeholder="Jump to RefDes/Net/Pin, or type > for commands (>explode 50%, >finish enig)..."
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close search palette"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-800 bg-slate-950/40 px-3 py-1.5">
          <div className="flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                disabled={isSuperMode}
                onClick={() => setKindFilter(f.key)}
                className={`rounded px-2 py-0.5 text-[11px] font-medium disabled:opacity-40 ${
                  !isSuperMode && kindFilter === f.key
                    ? 'bg-cyan-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setQuery(isSuperMode ? '' : '>');
              inputRef.current?.focus();
            }}
            className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${
              isSuperMode ? 'bg-amber-600 text-slate-950' : 'bg-slate-800 text-amber-300 hover:bg-slate-700'
            }`}
          >
            &gt; Commands
          </button>
        </div>

        <ul className="max-h-80 overflow-y-auto divide-y divide-slate-800/60 p-1">
          {results.map((entry, idx) => (
            <li key={entry.id}>
              <button
                ref={(node) => { itemRefs.current[idx] = node; }}
                type="button"
                data-command-item={entry.id}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => executeSelected(idx)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs ${
                  idx === activeIndex ? 'bg-cyan-950/70 text-cyan-100' : 'text-slate-200 hover:bg-slate-800/70'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-mono font-semibold">{entry.title}</div>
                  {entry.subtitle && (
                    <div className="truncate text-[11px] text-slate-400">{entry.subtitle}</div>
                  )}
                </div>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    entry.badge === 'RUN'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-slate-800 text-cyan-300'
                  }`}
                >
                  {entry.badge}
                </span>
              </button>
            </li>
          ))}
          {!results.length && (
            <li className="px-4 py-6 text-center text-xs text-slate-500">
              {isSuperMode
                ? 'Type a command like >focus U1, >explode 50%, >finish enig, or >export png-transparent'
                : 'No matching RefDes, net, pin, layer, or action.'}
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
