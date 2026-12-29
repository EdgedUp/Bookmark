/**
 * Built-in design review checklist templates (extracted from review.ts).
 */
import type { ChecklistTemplateId, ReviewSeverity } from './review';

interface TemplateItemDef {
  section: string;
  text: string;
  severity: ReviewSeverity;
  guidance: string;
}

export interface ChecklistTemplate {
  id: ChecklistTemplateId;
  label: string;
  description: string;
  items: TemplateItemDef[];
}

const ti = (section: string, text: string, severity: ReviewSeverity, guidance = ''): TemplateItemDef => ({
  section, text, severity, guidance,
});

export const CHECKLIST_TEMPLATES: Record<ChecklistTemplateId, ChecklistTemplate> = {
  'hi-rel': {
    id: 'hi-rel',
    label: 'Hi-Rel / Space',
    description: 'MIL / space-grade design review: derating, parts control, workmanship, screening.',
    items: [
      ti('Parts', 'All parts are on the approved parts list / QPL-QML or have an approved deviation', 'critical', 'Cross-check BOM against APL; flag commercial-grade substitutions.'),
      ti('Parts', 'EEE derating analysis complete (voltage, current, power, temperature) per project derating criteria', 'critical'),
      ti('Parts', 'Single-point failures and FMEA reviewed; no unmitigated catastrophic failure modes', 'critical'),
      ti('Design', 'Worst-case analysis (WCA) complete for critical circuits incl. radiation/SEE where applicable', 'major'),
      ti('Design', 'Creepage/clearance and corona/high-voltage spacing verified for operating environment', 'major'),
      ti('Materials', 'Materials & processes list approved; outgassing (ASTM E595) acceptable for vacuum use', 'major'),
      ti('Materials', 'Conformal coat / staking plan defined for vibration and thermal cycling', 'major'),
      ti('Workmanship', 'Soldering & workmanship standard invoked (e.g. IPC J-STD-001 Space Addendum / NASA-STD-8739)', 'major'),
      ti('Workmanship', 'ESD controls and handling plan documented for flight hardware', 'minor'),
      ti('Verification', 'Qualification / protoflight test flow defined (vibration, thermal vacuum/cycle, burn-in)', 'major'),
      ti('Verification', 'Radiation hardness assurance (RHA) levels verified against mission dose', 'major'),
      ti('Documentation', 'As-designed vs as-built configuration and traceability plan in place', 'minor'),
    ],
  },
  general: {
    id: 'general',
    label: 'General',
    description: 'Baseline PDR/CDR-style review applicable to any board spin.',
    items: [
      ti('Requirements', 'Design meets all allocated requirements; open TBD/TBR items listed with owners', 'critical'),
      ti('Requirements', 'Interfaces (electrical, mechanical, software) defined and consistent with ICD', 'major'),
      ti('Design', 'Schematic peer review complete; no unresolved reviewer comments', 'major'),
      ti('Design', 'Layout review complete (placement, routing, planes, keep-outs)', 'major'),
      ti('Analysis', 'Power budget and thermal analysis within allocation with margin', 'major'),
      ti('Analysis', 'Signal/power integrity analysis done where required', 'minor'),
      ti('Risk', 'Top risks identified with mitigation and fallback plans', 'major'),
      ti('Schedule', 'Long-lead parts identified; procurement risk accepted by program', 'minor'),
      ti('Verification', 'Test plan covers requirements verification (analysis/inspection/test/demo)', 'major'),
      ti('Documentation', 'Drawing package, BOM, and revision history complete and released', 'minor'),
    ],
  },
  fabrication: {
    id: 'fabrication',
    label: 'Fabrication (DFM)',
    description: 'Bare-board manufacturability, stackup, tolerances, panelization.',
    items: [
      ti('Stackup', 'Stackup, materials, and impedance targets specified and achievable by chosen fab', 'critical'),
      ti('Geometry', 'Min trace/space, annular ring, and drill sizes within fab capability with margin', 'major'),
      ti('Geometry', 'Copper-to-edge, slot, and cutout clearances meet fab rules', 'major'),
      ti('Finish', 'Surface finish, solder mask, and legend specified; mask dams adequate', 'minor'),
      ti('Tolerances', 'Board outline, hole, and impedance tolerances stated on fab drawing', 'major'),
      ti('Panel', 'Panelization, fiducials, tooling holes, and depanelization method defined', 'minor'),
      ti('Quality', 'Fab notes invoke IPC class, UL/flammability, and material certs as required', 'major'),
      ti('Quality', 'Test coupon / impedance coupon requirements specified', 'minor'),
      ti('Data', 'Gerber/ODB++/IPC-2581 package verified (apertures, drill, netlist compare)', 'critical'),
    ],
  },
  assembly: {
    id: 'assembly',
    label: 'Assembly (DFA)',
    description: 'SMT/through-hole assembly, reflow, inspection, and test access.',
    items: [
      ti('Placement', 'Component spacing allows pick-and-place, rework, and inspection access', 'major'),
      ti('Placement', 'Polarity / pin-1 markings unambiguous; no mirrored footprints', 'critical'),
      ti('Process', 'Reflow profile compatible with all parts (MSL, peak temp, large thermal masses)', 'major'),
      ti('Process', 'Wave/selective solder or hand-solder steps identified for through-hole parts', 'minor'),
      ti('Inspection', 'AOI / X-ray inspection plan covers BGA/QFN hidden joints', 'major'),
      ti('Test', 'ICT / flying-probe / boundary-scan access adequate; test points not tented', 'major'),
      ti('BOM', 'BOM has approved alternates for sole-source / long-lead parts', 'major'),
      ti('BOM', 'DNP / variant population clearly documented per assembly variant', 'minor'),
      ti('Handling', 'ESD, moisture-sensitivity, and bake-out handling notes on assembly drawing', 'minor'),
    ],
  },
  electrical: {
    id: 'electrical',
    label: 'Electrical',
    description: 'Power, signal integrity, grounding, protection, and EMC.',
    items: [
      ti('Power', 'Power tree, sequencing, and inrush verified; regulators stable with actual loads', 'critical'),
      ti('Power', 'Decoupling strategy adequate per device; bulk capacitance and PDN impedance checked', 'major'),
      ti('Signal', 'High-speed interfaces meet length/skew/impedance constraints; reference planes continuous', 'major'),
      ti('Signal', 'Clock distribution, termination, and crosstalk reviewed', 'major'),
      ti('Grounding', 'Grounding/shielding strategy defined; chassis vs signal ground bonding reviewed', 'major'),
      ti('Protection', 'ESD, overvoltage, overcurrent, and reverse-polarity protection adequate', 'major'),
      ti('EMC', 'EMC design rules applied (filtering, connector shielding, edge rates)', 'minor'),
      ti('Analog', 'Analog front-end noise, offset, and calibration reviewed', 'minor'),
      ti('Safety', 'Isolation barriers, creepage/clearance, and safety agency requirements met', 'critical'),
    ],
  },
  mechanical: {
    id: 'mechanical',
    label: 'Mechanical',
    description: 'Fit, mounting, thermal path, connectors, and environment.',
    items: [
      ti('Fit', 'Board outline, keep-outs, and height restrictions verified against enclosure model', 'critical'),
      ti('Fit', 'Connector mating, cable bend radius, and access for mating/unmating verified', 'major'),
      ti('Mounting', 'Mounting holes, standoffs, and fastener torque / thread engagement defined', 'major'),
      ti('Thermal', 'Thermal path for hot components (heatsinks, vias, chassis conduction) verified', 'major'),
      ti('Structural', 'Board stiffness, vibration/shock response, and heavy-part retention reviewed', 'major'),
      ti('Tolerance', 'Tolerance stack-up for mating features within limits', 'minor'),
      ti('Environment', 'Operating/storage temperature, humidity, and altitude ratings verified', 'minor'),
      ti('Service', 'Field replacement / service access and labeling reviewed', 'minor'),
    ],
  },
  documentation: {
    id: 'documentation',
    label: 'Documentation',
    description: 'Drawings, specs, procedures, and configuration control.',
    items: [
      ti('Drawings', 'Schematic, assembly, and fab drawings released at correct revision', 'critical'),
      ti('Drawings', 'BOM revision matches assembly drawing; approved alternates listed', 'major'),
      ti('Specs', 'Procurement / performance specifications current and traceable to requirements', 'major'),
      ti('Procedures', 'Assembly, test, and acceptance procedures written and reviewed', 'major'),
      ti('Config', 'ECO / revision history complete; effectivity and disposition recorded', 'major'),
      ti('Config', 'Firmware/software version compatibility with this hardware revision stated', 'minor'),
      ti('Compliance', 'Regulatory / compliance evidence (UL, CE, RoHS/REACH) on file as applicable', 'minor'),
      ti('Archive', 'Design database, libraries, and analysis files archived under configuration control', 'minor'),
    ],
  },
};

export const CHECKLIST_TEMPLATE_LIST: ChecklistTemplate[] = Object.values(CHECKLIST_TEMPLATES);
