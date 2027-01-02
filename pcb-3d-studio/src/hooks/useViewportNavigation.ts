import { useEffect, type RefObject } from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import type { ContextComponent, ContextPickedTarget } from '../plugins/models/ComponentContextMenu';
import { useViewerStore } from '../state/viewerStore';
import {
  applyViewerCameraPose,
  attachCameraNavigation,
  readViewerCameraPose,
  resetViewerCameraUp,
  SYNTHETIC_PICK_EVENT,
} from '../core/cameraNavigation';

export interface ContextMenuPayload {
  x: number;
  y: number;
  component: ContextComponent;
  pickedTarget?: ContextPickedTarget | null;
}

export interface UseViewportNavigationOptions {
  viewportRef: RefObject<HTMLElement | null>;
  viewerRef: RefObject<BoardViewerElement | null>;
  onContextMenu: (menu: ContextMenuPayload | null) => void;
  /** Stationary-click overlay reverse pick; true consumes the click. */
  interceptPick?: (clientX: number, clientY: number) => boolean;
}

/**
 * Attaches mouse/trackpad camera navigation and right-click context picking
 * to the 3D viewport container element. Preserves exact pin/pad/via targets
 * so rework white-wires anchor to the real pad instead of component center.
 */
export function useViewportNavigation({
  viewportRef,
  viewerRef,
  onContextMenu,
  interceptPick,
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
      getPose: () => readViewerCameraPose(viewerRef.current),
      setPose: (pose) => applyViewerCameraPose(viewerRef.current, pose, false),
      getBounds: () => viewerRef.current?.getBoardBounds() ?? null,
      resetView: () => {
        resetViewerCameraUp(viewerRef.current);
        const selection = useViewerStore.getState().selection;
        if (selection) viewerRef.current?.focus(selection.id);
        else viewerRef.current?.frame();
      },
      isLoaded: () => Boolean(viewerRef.current?.loaded),
      pickAt: firePick,
      interceptPick,
      onContextPick: (clientX, clientY, pointerId, pointerType) => {
        firePick(clientX, clientY, pointerId, pointerType);
        const store = useViewerStore.getState();
        const info = store.selection;
        if (!info) {
          onContextMenu(null);
          return;
        }
        const compId =
          info.kind === 'component'
            ? info.id
            : typeof info.properties?.component === 'string'
              ? info.properties.component
              : null;
        const row = store.bomRows.find((r) => r.id === compId || r.refDes === compId || r.refDes === info.id);
        const pinSummary = info.kind === 'pin' ? store.pins.find((p) => p.id === info.id) : undefined;
        const isDirectPadOrVia =
          info.kind === 'pin' ||
          info.kind === 'feature' ||
          info.id.startsWith('via/') ||
          info.id.startsWith('hole/');

        const pickedTarget: ContextPickedTarget = {
          id: info.id,
          kind: info.kind,
          pinNumber: pinSummary?.number ?? (typeof info.properties?.number === 'string' ? info.properties.number : undefined),
          netName: pinSummary?.netName ?? (typeof info.properties?.net === 'string' ? info.properties.net : undefined),
          label: pinSummary
            ? `${pinSummary.refDes}.${pinSummary.number}${pinSummary.netName ? ` (${pinSummary.netName})` : ''}`
            : info.id,
        };

        if (!row && !compId && !isDirectPadOrVia) {
          onContextMenu(null);
          return;
        }
        onContextMenu({
          x: clientX,
          y: clientY,
          pickedTarget,
          component: {
            id: row?.id ?? compId ?? info.id,
            refDes: row?.refDes ?? pinSummary?.refDes ?? compId ?? info.id,
            partNumber: row?.partNumber ?? String(info.properties?.part ?? ''),
            packageName: row?.packageName ?? String(info.properties?.package ?? ''),
          },
        });
      },
    });
  }, [viewportRef, viewerRef, onContextMenu, interceptPick]);
}
