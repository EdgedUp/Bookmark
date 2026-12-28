/**
 * Shared IPC-2581 primary-Step selection, used by both the geometry
 * parser and the connectivity XML scan so the two never diverge on
 * which Step(s) describe the board being viewed.
 *
 * Selection order:
 *  1. The first Content <StepRef> naming an existing Step.
 *  2. Otherwise a root Step (not referenced by any <StepRepeat>),
 *     preferring type PANEL, then BOARD, then other types; within a
 *     type tier, the Step with the richest own content (profile,
 *     components, features/repeats); document order breaks ties.
 *  3. Otherwise (every Step is repeat-referenced, e.g. a cycle) the
 *     first Step.
 */

export interface IpcStepInfo {
  name: string;
  type?: string;
  hasProfile?: boolean;
  componentCount?: number;
  /** Own LayerFeature / StepRepeat / feature count (richness signal). */
  featureCount?: number;
  /** Names of Steps this Step instantiates via <StepRepeat>. */
  stepRepeatRefs?: readonly string[];
}

function typeRank(type: string | undefined): number {
  const t = (type ?? '').trim().toUpperCase();
  if (t === 'PANEL') return 0;
  if (t === 'BOARD') return 1;
  return 2;
}

function richness(step: IpcStepInfo): number {
  return (
    (step.hasProfile ? 4 : 0) +
    ((step.componentCount ?? 0) > 0 ? 2 : 0) +
    ((step.featureCount ?? 0) > 0 ? 1 : 0)
  );
}

/** Index of the primary Step, or -1 when there are no Steps. */
export function selectPrimaryStepIndex(
  steps: readonly IpcStepInfo[],
  contentStepRefs: readonly string[],
): number {
  if (steps.length === 0) return -1;
  const byName = new Map<string, number>();
  steps.forEach((step, i) => {
    if (step.name && !byName.has(step.name)) byName.set(step.name, i);
  });
  for (const ref of contentStepRefs) {
    const idx = byName.get(ref);
    if (idx !== undefined) return idx;
  }
  const referenced = new Set<string>();
  for (const step of steps) {
    for (const ref of step.stepRepeatRefs ?? []) referenced.add(ref);
  }
  let best = -1;
  for (let i = 0; i < steps.length; i++) {
    if (referenced.has(steps[i].name)) continue;
    if (best === -1) {
      best = i;
      continue;
    }
    const rankDelta = typeRank(steps[i].type) - typeRank(steps[best].type);
    if (rankDelta < 0 || (rankDelta === 0 && richness(steps[i]) > richness(steps[best]))) {
      best = i;
    }
  }
  return best === -1 ? 0 : best;
}

/**
 * Indices of the selected Step plus every Step transitively referenced
 * from it through <StepRepeat> (cycle-safe; duplicate names resolve to
 * the first Step with that name).
 */
export function reachableStepIndices(
  steps: readonly IpcStepInfo[],
  selectedIndex: number,
): Set<number> {
  const out = new Set<number>();
  if (selectedIndex < 0 || selectedIndex >= steps.length) return out;
  const byName = new Map<string, number>();
  steps.forEach((step, i) => {
    if (step.name && !byName.has(step.name)) byName.set(step.name, i);
  });
  const queue = [selectedIndex];
  while (queue.length > 0) {
    const idx = queue.pop()!;
    if (out.has(idx)) continue;
    out.add(idx);
    for (const ref of steps[idx].stepRepeatRefs ?? []) {
      const target = byName.get(ref);
      if (target !== undefined && !out.has(target)) queue.push(target);
    }
  }
  return out;
}
