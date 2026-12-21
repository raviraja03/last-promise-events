import { Injectable } from "@nestjs/common";

import type { Principal } from "../../common/auth/index.js";
import type { PrismaService, PrismaTx } from "../../infrastructure/prisma/index.js";
import type { LeadStage, SubjectType } from "./crm-rules.js";

export type Db = PrismaTx | PrismaService["client"];

/** What a module tells the CRM about one of its records: whether the caller may see or change it. */
export interface SubjectAccess {
  /** The permissions that guard reading and changing the subject (refused with 403 when not held at all). */
  readonly readKey: string;
  readonly writeKey: string;
  /** Loads the subject and checks the caller may read it (404 when missing or out of scope). */
  read(db: Db, principal: Principal, id: string): Promise<{ label: string }>;
  /** As `read`, for adding notes, files and follow-ups to it. */
  write(db: Db, principal: Principal, id: string): Promise<{ label: string }>;
}

export interface LeadStageChange {
  readonly leadId: string;
  readonly enquiryId: string | null;
  readonly from: LeadStage;
  readonly to: LeadStage;
  readonly actorId: string;
  readonly reason: string | null;
}

export type LeadStageHook = (tx: PrismaTx, change: LeadStageChange) => Promise<void>;

/**
 * Dependency inversion between the CRM and the modules that use it (ADR-004). The CRM owns notes,
 * follow-ups and attachments for records it does not own (enquiries, projects), and the enquiries
 * module mirrors lead stages onto the website's enquiry status. Rather than import those modules
 * (which import the CRM), they register here at start-up:
 * - subject access: how to check that the caller may see or change a subject;
 * - lead stage hooks: run inside the transaction that moves a lead, so the mirror commits with it.
 */
@Injectable()
export class CrmSubjects {
  private readonly subjects = new Map<SubjectType, SubjectAccess>();
  private readonly stageHooks: LeadStageHook[] = [];

  register(type: SubjectType, access: SubjectAccess): void {
    if (this.subjects.has(type)) throw new Error(`CRM subject ${type} registered twice`);
    this.subjects.set(type, access);
  }

  access(type: SubjectType): SubjectAccess {
    const access = this.subjects.get(type);
    if (!access) throw new Error(`CRM subject ${type} has no registered access check`);
    return access;
  }

  onLeadStageChanged(hook: LeadStageHook): void {
    this.stageHooks.push(hook);
  }

  async leadStageChanged(tx: PrismaTx, change: LeadStageChange): Promise<void> {
    for (const hook of this.stageHooks) await hook(tx, change);
  }
}
