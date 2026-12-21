import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { CrmModule } from "../crm/index.js";
import { RbacModule } from "../rbac/index.js";
import { UsersModule } from "../users/index.js";
import { EnquiriesController } from "./enquiries.controller.js";
import { EnquiriesService } from "./enquiries.service.js";

/**
 * Enquiries (Phase 6, D24): the website's `event_enquiries` are the intake (D24.1). Its public form
 * (POST /api/enquiries) and legacy /admin keep working unchanged; this module adds CRM triage (source,
 * assignment, priority, status with the legacy activity trail), staff-taken enquiries, conversion to a
 * lead, and mirrors the lead's stage back onto the enquiry's status. Notes, follow-ups and files go
 * through the CRM (registered as the "enquiry" subject).
 * Owns: enquiry_crm. Reads and writes (without changing their schema): event_enquiries, enquiry_activity.
 * Depends on: audit, crm, rbac, users.
 */
@Module({
  imports: [AuditModule, CrmModule, RbacModule, UsersModule],
  controllers: [EnquiriesController],
  providers: [EnquiriesService],
})
export class EnquiriesModule {}
