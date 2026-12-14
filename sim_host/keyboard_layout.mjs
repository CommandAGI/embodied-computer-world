/**
 * Workstation geometry & ANSI 61-key layout — single source of truth imported directly from
 * CommandAGI's shared open-source sim kernel (`core/packages/domain/world/office-workstation.js`).
 */

export {
  OFFICE_DESK as DESK,
  OFFICE_KEYBOARD as KEYBOARD,
  OFFICE_MOUSEPAD as MOUSEPAD,
  OFFICE_MOUSE as MOUSE,
  OFFICE_MONITOR as MONITOR,
  mulberry32,
  buildOfficeAnsi61Keys as buildAnsi61Keys,
  officeMousepadFrictionAt as mousepadFrictionAt,
  buildGroundedOfficeWorkstation,
  auditWorkstationGrounding,
} from '../core/packages/domain/world/office-workstation.js';

export {
  WORKPLACE_PRESETS,
  WORKPLACE_METADATA,
  HUMAN_LOOKS,
} from '../core/packages/domain/world/workplace-suite.js';

export {
  createDomainMechanisms,
} from '../core/packages/domain/world/interactive-mechanisms.js';

export {
  CausalityAuditor,
} from '../core/packages/domain/world/physical-mechanics.js';
export { buildWorkplaceEnvironment, mechanismPreset } from './flagship.mjs';
