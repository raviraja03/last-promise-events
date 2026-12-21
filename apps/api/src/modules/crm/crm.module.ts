import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { RbacModule } from "../rbac/index.js";
import { UsersModule } from "../users/index.js";
import {
  CrmRecordsController,
  CustomersController,
  LeadsController,
  ProposalsController,
} from "./crm.controller.js";
import { CrmRecordsService } from "./crm-records.service.js";
import { CrmSubjects } from "./crm-subjects.js";
import { CustomersService } from "./customers.service.js";
import { LeadsService } from "./leads.service.js";
import { ProposalsService } from "./proposals.service.js";

/**
 * CRM (Phase 6, D24): customer profiles with duplicate detection and merging, interaction history,
 * leads and the pipeline (stage history, assignment, requirements), proposals (quote only), and the
 * notes, follow-ups and private attachments used by enquiries, leads, customers and projects.
 * Scope: ASSIGNED_LEAD and OWNED_RECORD grants limit a sales executive to their own records.
 * Owns: crm_customers, crm_leads, crm_lead_stage_history, crm_requirements, crm_interactions, crm_notes,
 *   crm_follow_ups, crm_attachments, crm_proposals, crm_proposal_items, crm_proposal_revisions.
 * Depends on: audit, media (image sniffing), rbac, users. Used by enquiries and operations, which
 *   register their records with CrmSubjects (no import back into them, ADR-004).
 */
@Module({
  imports: [AuditModule, RbacModule, UsersModule],
  controllers: [CustomersController, LeadsController, ProposalsController, CrmRecordsController],
  providers: [CrmSubjects, CustomersService, LeadsService, ProposalsService, CrmRecordsService],
  exports: [CrmSubjects, CustomersService, LeadsService, CrmRecordsService],
})
export class CrmModule {}
