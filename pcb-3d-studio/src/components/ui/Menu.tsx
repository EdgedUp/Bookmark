/**
 * Shared accessible Menu primitive (Stage 3 / #8).
 * Handles ArrowDown/ArrowUp/Home/End navigation, Escape return-focus, and
 * click-outside dismissal using semantic .pcb-* design tokens.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { nextRovingIndex } from './navKeys';

export interface MenuProps {
  open: boolean;
  onClose: (returnFocus?: boolean) => void;
  anchorRef?: React.RefObject<HTMLElement | null>;
  ariaLabel: string;
  id?: string;
  testId?: string;
  className?: string;
  children: ReactNode;
}

export function Menu({
  open,
  onClose,
  anchorRef,
  ariaLabel,
  id,
  testId,
  className = '',
  children,
}: MenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // Menu pattern: move focus to the first enabled item on open so
    // Arrow/Home/End navigation starts inside the menu. Keyed on
    // `open` only so re-renders never steal focus back.
    menuRef.current
      ?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')
      ?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current && !menuRef.current.contains(target)
        && (!anchorRef?.current || !anchorRef.current.contains(target))
      ) {
        onClose(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose(true);
        return;
      }
      const items = Array.from(
        menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [],
      );
      if (items.length === 0) return;
      const idx = items.indexOf(document.activeElement as HTMLElement);
      const next = nextRovingIndex(e.key, idx, items.length, 'vertical');
      if (next !== null) {
        e.preventDefault();
        items[next]?.focus();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;
  return (
    <div
      ref={menuRef}
      id={id}
      data-testid={testId}
      role="menu"
      aria-label={ariaLabel}
      className={`pcb-card pointer-events-auto rounded-xl p-1.5 shadow-2xl ${className}`}
    >
      {children}
    </div>
  );
}
