// Public API of the operations module. Other modules import from here only (ADR-004).
export { OperationsModule } from "./operations.module.js";
export {
  INCIDENT_STATUSES,
  PROJECT_STATUSES,
  PROJECT_TRANSITIONS,
  type ProjectStatus,
  TASK_STATUSES,
} from "./operations-rules.js";
