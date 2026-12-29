/**
 * Shared accessible Tabs / TabPanel primitive (Stage 3 / #8).
 * Implements WAI-ARIA roving tabindex + ArrowLeft/ArrowRight/Home/End keys
 * using semantic .pcb-* design tokens.
 */
import { useRef, type ReactNode } from 'react';
import { nextRovingIndex } from './navKeys';

export interface TabItem<T extends string = string> {
  id: T;
  label: ReactNode;
  title?: string;
  domId?: string;
  testId?: string;
  disabled?: boolean;
  controlsId?: string;
}

export interface TabsProps<T extends string = string> {
  items: ReadonlyArray<TabItem<T>>;
  activeId: T;
  onSelect: (id: T) => void;
  ariaLabel: string;
  panelId?: string;
  className?: string;
}

export function Tabs<T extends string = string>({
  items,
  activeId,
  onSelect,
  ariaLabel,
  panelId,
  className = '',
}: TabsProps<T>) {
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(0, items.findIndex((t) => t.id === activeId));

  const onKeyDown = (index: number) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const next = nextRovingIndex(
      e.key,
      index,
      items.length,
      'horizontal',
      (i) => Boolean(items[i]?.disabled),
    );
    if (next === null) return;
    e.preventDefault();
    const target = items[next];
    if (!target) return;
    btnRefs.current[next]?.focus();
    onSelect(target.id);
  };

  return (
    <div role="tablist" aria-label={ariaLabel} className={className}>
      {items.map((item, i) => {
        const selected = item.id === activeId;
        return (
          <button
            key={item.id}
            ref={(el) => { btnRefs.current[i] = el; }}
            id={item.domId}
            data-testid={item.testId}
            type="button"
            role="tab"
            disabled={item.disabled}
            aria-selected={selected}
            aria-controls={item.controlsId ?? panelId}
            tabIndex={selected || (activeIndex === 0 && i === 0 && !items.some((t) => t.id === activeId)) ? 0 : -1}
            title={item.title}
            onClick={() => onSelect(item.id)}
            onKeyDown={onKeyDown(i)}
            className={
              (selected ? 'pcb-chip-active' : 'pcb-chip')
              + ' inline-flex min-h-[28px] shrink-0 items-center gap-1.5 rounded-md '
              + 'px-2 py-1 text-[11px] font-medium transition-colors '
              + 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 '
              + 'disabled:opacity-40'
            }
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

export interface TabPanelProps {
  id: string;
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}

export function TabPanel({ id, labelledBy, className = '', children }: TabPanelProps) {
  return (
    <div
      id={id}
      role="tabpanel"
      aria-labelledby={labelledBy}
      className={className}
    >
      {children}
    </div>
  );
}
