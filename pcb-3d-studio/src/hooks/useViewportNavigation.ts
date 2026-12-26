import { useEffect, type RefObject } from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import type { ContextComponent } from '../plugins/models/ComponentContextMenu';
import { useViewerStore } from '../state/viewerStore';
import {
  attachCameraNavigation,
  SYNTHETIC_PICK_EVENT,
  type CameraPose,
} from '../core/cameraNavigation';

export interface UseViewportNavigationOptions {
  viewportRef: RefObject<HTMLElement | null>;
  viewerRef: RefObject<BoardViewerElement | null>;
  onContextMenu: (menu: { x: number; y: number; component: ContextComponent } | null) => void;
}

/**
 * Attaches mouse/trackpad camera navigation and right-click context picking
 * to the 3D viewport container element.
 */
export function useViewportNavigation({
  viewportRef,
  viewerRef,
  onContextMenu,
}: UseViewportNavigationOptions): void {
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const firePick = (clientX: number, clientY: number, pointerId: number, pointerType: string) => {
      const canvas = viewerRef.current?.shadowRoot?.querySelector('canvas');
      if (!canvas) return;
      const fire = (type: string, buttons: number) => {
        const event = new PointerEvent(type, {
          bubbles: true,
          composed: true,
          cancelable: true,
          pointerId,
          pointerType,
          button: 0,
          buttons,
          clientX,
          clientY,
          isPrimary: true,
        });
        (event as unknown as Record<string, unknown>)[SYNTHETIC_PICK_EVENT] = true;
        canvas.dispatchEvent(event);
      };
      const originalCapture = canvas.setPointerCapture;
      const originalRelease = canvas.releasePointerCapture;
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      try {
        fire('pointerdown', 1);
        fire('pointerup', 0);
      } finally {
        canvas.setPointerCapture = originalCapture;
        canvas.releasePointerCapture = originalRelease;
      }
    };
    return attachCameraNavigation(element, {
      getPose: () => viewerRef.current?.getCameraState() as CameraPose | null,
      setPose: (pose) => viewerRef.current?.setCameraState(pose, false),
      getBounds: () => viewerRef.current?.getBoardBounds() ?? null,
      resetView: () => {
        const selection = useViewerStore.getState().selection;
        if (selection) viewerRef.current?.focus(selection.id);
        else viewerRef.current?.frame();
      },
      isLoaded: () => Boolean(viewerRef.current?.loaded),
      pickAt: firePick,
      onContextPick: (clientX, clientY, pointerId, pointerType) => {
        firePick(clientX, clientY, pointerId, pointerType);
        const store = useViewerStore.getState();
        const info = store.selection;
        const compId =
          info?.kind === 'component'
            ? info.id
            : typeof info?.properties?.component === 'string'
              ? info.properties.component
              : null;
        const row = store.bomRows.find((r) => r.id === compId || r.refDes === compId || r.refDes === info?.id);
        if (!row && !compId) {
          onContextMenu(null);
          return;
        }
        onContextMenu({
          x: clientX,
          y: clientY,
          component: {
            id: row?.id ?? compId ?? '',
            refDes: row?.refDes ?? compId ?? '',
            partNumber: row?.partNumber ?? String(info?.properties?.part ?? ''),
            packageName: row?.packageName ?? String(info?.properties?.package ?? ''),
          },
        });
      },
    });
  }, [viewportRef, viewerRef, onContextMenu]);
}
