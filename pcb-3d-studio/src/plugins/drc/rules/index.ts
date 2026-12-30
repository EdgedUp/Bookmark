import { annularRingRule } from './annularRing';
import { drillClearanceRule, traceClearanceRule } from './clearance';
import { componentOverlapRule } from './componentOverlap';
import { edgeClearanceRule } from './edgeClearance';
import { floatingCopperRule } from './floatingCopper';
import { holeClearanceRule } from './holeClearance';
import { singlePinNetRule } from './singlePinNet';
import { thermalReliefRule } from './thermalRelief';
import { traceWidthRule } from './traceWidth';
import type { DrcRuleModule } from './types';
import { unroutedNetRule } from './unroutedNet';

/**
 * Ordered list of all DRC rule modules. Preserves original execution order
 * so global/per-rule truncation matches baseline golden outputs byte-for-byte.
 */
export const DRC_RULES: readonly DrcRuleModule[] = [
  annularRingRule,
  floatingCopperRule,
  traceWidthRule,
  edgeClearanceRule,
  traceClearanceRule,
  drillClearanceRule,
  holeClearanceRule,
  thermalReliefRule,
  componentOverlapRule,
  singlePinNetRule,
  unroutedNetRule,
];

export {
  annularRingRule,
  floatingCopperRule,
  traceWidthRule,
  edgeClearanceRule,
  traceClearanceRule,
  drillClearanceRule,
  holeClearanceRule,
  thermalReliefRule,
  componentOverlapRule,
  singlePinNetRule,
  unroutedNetRule,
};
