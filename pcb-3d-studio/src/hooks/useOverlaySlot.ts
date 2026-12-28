import { useCallback, useEffect, useState } from 'react';
import type { CopperIslandOverlayData } from '../plugins/connectivity/connectivity';
import type { CopperPathOverlayData } from '../plugins/signals/CopperPathOverlay';
import { useViewerStore } from '../state/viewerStore';

export type OverlaySlot =
  | { kind: 'copper-island'; netId: string; netName: string; data: CopperIslandOverlayData }
  | { kind: 'copper-path'; data: CopperPathOverlayData }
  | { kind: 'route'; data: CopperPathOverlayData };

/**
 * Single mutually-exclusive 3D overlay slot for copper-island,
 * copper-path, and sequential route overlays. Publishing one unmounts
 * (disposes) the previous; a null clear only applies to its own kind
 * so a panel unmount cleanup cannot clobber a successor overlay.
 */
export function useOverlaySlot() {
  const [overlaySlot, setOverlaySlot] = useState<OverlaySlot | null>(null);
  const boardSha256 = useViewerStore((s) => s.boardSha256);
  const sessionId = useViewerStore((s) => s.session.id);

  const copperIslandOverlay = overlaySlot?.kind === 'copper-island' ? overlaySlot : null;
  const copperPathOverlay = overlaySlot?.kind === 'copper-path' ? overlaySlot.data : null;
  const routeOverlay = overlaySlot?.kind === 'route' ? overlaySlot.data : null;

  const handleCopperPathOverlayChange = useCallback((data: CopperPathOverlayData | null) => {
    setOverlaySlot((prev) => {
      if (!data) return prev?.kind === 'copper-path' ? null : prev;
      return prev?.kind === 'copper-path' && prev.data === data
        ? prev : { kind: 'copper-path', data };
    });
  }, []);

  const handleRouteOverlayChange = useCallback((data: CopperPathOverlayData | null) => {
    setOverlaySlot((prev) => {
      if (!data) return prev?.kind === 'route' ? null : prev;
      return prev?.kind === 'route' && prev.data === data
        ? prev : { kind: 'route', data };
    });
  }, []);

  const handleCopperIslandOverlayChange = useCallback((
    payload: { netId: string; netName: string; data: CopperIslandOverlayData } | null,
  ) => {
    setOverlaySlot((prev) => {
      if (!payload) return prev?.kind === 'copper-island' ? null : prev;
      return prev?.kind === 'copper-island' && prev.data === payload.data
        && prev.netId === payload.netId
        ? prev : { kind: 'copper-island', ...payload };
    });
  }, []);

  // Board/session change disposes any active overlay (covers panel-unmounted loads).
  useEffect(() => {
    setOverlaySlot(null);
  }, [boardSha256, sessionId]);

  return {
    overlaySlot,
    setOverlaySlot,
    copperIslandOverlay,
    copperPathOverlay,
    routeOverlay,
    handleCopperPathOverlayChange,
    handleRouteOverlayChange,
    handleCopperIslandOverlayChange,
  };
}
