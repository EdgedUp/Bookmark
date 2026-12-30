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
 * Ordered list of all DRC rule modules. Execution order determines violation
 * IDs and which findings survive global/per-rule caps; golden snapshots pin
 * the exact stored order and IDs for the fixture corpus.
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
