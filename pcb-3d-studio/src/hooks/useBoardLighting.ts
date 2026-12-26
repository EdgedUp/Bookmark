import { useCallback, useEffect, useState, type RefObject } from 'react';
import type { BoardLightingOptions, BoardViewerElement } from '@boardui/viewer';
import {
  DEFAULT_LIGHTING,
  loadPersistedLighting,
  normalizeLighting,
  savePersistedLighting,
  type ResolvedLighting,
} from '../utils/lightingConfig';

/**
 * Owns persisted viewer lighting/glare state and syncs it to `<board-viewer>`.
 */
export function useBoardLighting(viewerRef: RefObject<BoardViewerElement | null>) {
  const [lighting, setLighting] = useState<ResolvedLighting>(() => loadPersistedLighting());

  useEffect(() => {
    viewerRef.current?.setLighting(lighting);
  }, [lighting, viewerRef]);

  const handleChangeLighting = useCallback((patch: Partial<BoardLightingOptions>) => {
    setLighting((prev) => {
      const next = normalizeLighting(patch.preset ? patch : { ...prev, ...patch });
      savePersistedLighting(next);
      viewerRef.current?.setLighting(next);
      return next;
    });
  }, [viewerRef]);

  const resetLighting = useCallback(() => {
    const next = { ...DEFAULT_LIGHTING };
    setLighting(next);
    savePersistedLighting(next);
    viewerRef.current?.setLighting(next);
  }, [viewerRef]);

  return { lighting, setLighting, handleChangeLighting, resetLighting };
}
