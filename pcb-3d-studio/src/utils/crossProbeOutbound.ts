import type { CrossProbeOutboundInput } from './crossProbeHandoff';

export interface CrossProbeTarget {
  input: Omit<CrossProbeOutboundInput, 'source' | 'boardName'>;
  label: string;
}

/**
 * Outbound ECAD cross-probe target precedence: active route chain,
 * then highlighted nets (multiple = route-chain), then the selected
 * component's refdes. Pure so the toolbar slice, hover card, and the
 * click handler all resolve identically from fresh inputs.
 */
export function resolveCrossProbeTarget(args: {
  routeNetNames: readonly string[];
  highlightedNetNames: readonly string[];
  selectedComponentId: string | null;
  selectionRefDes: string | null;
  bomRows: readonly { id: string; refDes: string }[];
}): CrossProbeTarget | null {
  const routeNames = [...new Set(args.routeNetNames.filter(Boolean))];
  if (routeNames.length > 1) {
    return {
      input: { kind: 'route-chain', netName: routeNames[0], routeNetNames: routeNames },
      label: `route (${routeNames.length} nets)`,
    };
  }
  if (routeNames.length === 1) {
    return { input: { kind: 'net', netName: routeNames[0] }, label: routeNames[0] };
  }
  const highlighted = [...new Set(args.highlightedNetNames.filter(Boolean))];
  if (highlighted.length > 1) {
    return {
      input: { kind: 'route-chain', netName: highlighted[0], routeNetNames: highlighted },
      label: `route (${highlighted.length} nets)`,
    };
  }
  if (highlighted.length === 1) {
    return { input: { kind: 'net', netName: highlighted[0] }, label: highlighted[0] };
  }
  const selectedRow = args.selectedComponentId
    ? args.bomRows.find((row) => row.id === args.selectedComponentId)
    : undefined;
  const refDes = selectedRow?.refDes || args.selectionRefDes;
  return refDes ? { input: { kind: 'refdes', refDes }, label: refDes } : null;
}
