import { useEffect, type RefObject } from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import { resetViewerCameraUp } from '../core/cameraNavigation';
import { useViewerStore } from '../state/viewerStore';
import { WORKSPACES } from '../config/workspaces';
import { isEditableTarget } from '../utils/toolNavigation';
import { isDialogOpen } from '../utils/dialogService';

export interface UseBoardKeyboardShortcutsOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  contextMenuOpen: boolean;
  featuresOpen: boolean;
  onCloseContextMenu: () => void;
  onCloseFeatures: () => void;
  onClearSelection: () => void;
  onToggleBareBoard: () => void;
  onSelectWorkspace?: (index: number) => void;
}

/**
 * Global keyboard shortcut handler for the 3D PCB viewer:
 * Ctrl/Cmd+K (search), Escape (dismiss modals/selection), T/B/I/F (views),
 * Shift+B (Bare Board), X (X-Ray), M (Measure), and 1-6 (Workspaces).
 * Editable fields (incl. contenteditable) never trigger shortcuts;
 * popovers own Escape via capture + stopPropagation before this runs.
 */
export function useBoardKeyboardShortcuts({
  viewerRef,
  contextMenuOpen,
  featuresOpen,
  onCloseContextMenu,
  onCloseFeatures,
  onClearSelection,
  onToggleBareBoard,
  onSelectWorkspace,
}: UseBoardKeyboardShortcutsOptions): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isDialogOpen()) return; // modal dialog owns the keyboard
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (useViewerStore.getState().boardName) {
          useViewerStore.getState().setCommandPaletteOpen(!useViewerStore.getState().commandPaletteOpen);
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      const inField = isEditableTarget(target);
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const s = useViewerStore.getState();
      if (e.key === 'Escape') {
        if (contextMenuOpen) onCloseContextMenu();
        else if (s.warningsPanelOpen) s.setWarningsPanelOpen(false);
        else if (featuresOpen) onCloseFeatures();
        else if (s.commandPaletteOpen) s.setCommandPaletteOpen(false);
        else if (s.sectionOpen) s.setSectionOpen(false);
        else if (s.appearanceOpen) s.setAppearanceOpen(false);
        else if (s.tutorialsOpen) s.setTutorialsOpen(false);
        else if (s.aboutOpen) s.setAboutOpen(false);
        else if (s.workflowHomeOpen && s.sidebarOpen) s.setWorkflowHomeOpen(false);
        else if (s.measureMode) s.setMeasureMode(false);
        else if (s.pinMode) s.setPinMode(false);
        else if (!inField) onClearSelection();
        return;
      }
      if (inField) return;
      // Full tutorial hub is modal: board shortcuts must not act behind
      // it. The docked Step Coach is intentionally non-blocking.
      if (s.tutorialsOpen && !s.tutorialsDocked && e.key !== '?') return;
      if (e.key === '?') {
        e.preventDefault();
        s.setTutorialsOpen(!s.tutorialsOpen);
        return;
      }
      if (!viewerRef.current?.loaded) return;
      const k = e.key.toLowerCase();
      if (k === 't') { resetViewerCameraUp(viewerRef.current); viewerRef.current.setView('top'); }
      else if (k === 'b' && e.shiftKey) onToggleBareBoard();
      else if (k === 'b') { resetViewerCameraUp(viewerRef.current); viewerRef.current.setView('bottom'); }
      else if (k === 'i') { resetViewerCameraUp(viewerRef.current); viewerRef.current.setView('iso'); }
      else if (k === 'x') s.setXray(!s.xray);
      else if (k === 'f' && s.selection) viewerRef.current.focus(s.selection.id);
      else if (k === 'm') {
        s.setMeasureMode(!s.measureMode);
        if (!s.measureMode) s.setActiveTab('measure');
      } else if (onSelectWorkspace && k >= '1' && k <= String(WORKSPACES.length)) {
        onSelectWorkspace(Number(k) - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    contextMenuOpen,
    featuresOpen,
    onClearSelection,
    onCloseContextMenu,
    onCloseFeatures,
    onSelectWorkspace,
    onToggleBareBoard,
    viewerRef,
  ]);
}
