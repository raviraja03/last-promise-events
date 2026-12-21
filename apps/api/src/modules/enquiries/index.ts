// Public API of the enquiries module. Other modules import from here only (ADR-004).
export { EnquiriesModule } from "./enquiries.module.js";
export {
  ENQUIRY_PRIORITIES,
  ENQUIRY_STATUSES,
  ENQUIRY_TRANSITIONS,
  type EnquiryStatus,
  LEAD_TO_ENQUIRY,
} from "./enquiry-rules.js";
