// Public API of the crm module. Other modules import from here only (ADR-004).
export { CRM_ATTACHMENT_CONTENT_TYPES, CRM_ATTACHMENT_UPLOAD_PATH } from "./crm.controller.js";
export { CrmModule } from "./crm.module.js";
export { ATTACHMENT_TYPES, CrmRecordsService, sniffAttachment } from "./crm-records.service.js";
export {
  CUSTOMER_KINDS,
  E164_PATTERN,
  LEAD_SOURCES,
  LEAD_STAGES,
  type LeadSource,
  type LeadStage,
  normalisePhone,
  proposalTotals,
  type RecordScope,
  recordScope,
  REQUIREMENT_CATEGORIES,
  type RequirementCategory,
  scopeWhere,
  type SubjectType,
} from "./crm-rules.js";
export { CrmSubjects, type Db, type LeadStageChange, type SubjectAccess } from "./crm-subjects.js";
export { type CustomerFields as CustomerFieldsInput, CustomersService } from "./customers.service.js";
export { assertStageMove, type LeadCreateInput, LeadsService } from "./leads.service.js";
