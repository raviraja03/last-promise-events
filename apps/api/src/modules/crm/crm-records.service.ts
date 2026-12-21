import { createHash, randomUUID } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import {
  ApiException,
  ErrorCode,
  invalidFields,
  invalidTransition,
  staleVersion,
} from "../../common/http/index.js";
import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { OBJECT_STORAGE, type ObjectStorage } from "../../infrastructure/storage/index.js";
import { AuditService } from "../audit/index.js";
import { sniffImage } from "../media/index.js";
import { AuthzService } from "../rbac/index.js";
import { StaffAccountsService } from "../users/index.js";
import type { SubjectType } from "./crm-rules.js";
import { CrmSubjects, type Db } from "./crm-subjects.js";

/** Private attachment types (D24): PDF documents and JPEG, PNG or WebP images, identified from the bytes. */
export const ATTACHMENT_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;

export function sniffAttachment(
  bytes: Buffer,
): { mimeType: (typeof ATTACHMENT_TYPES)[number]; extension: string } | null {
  if (bytes.length >= 8 && bytes.toString("latin1", 0, 5) === "%PDF-") {
    // A complete PDF ends with %%EOF (possibly followed by whitespace).
    if (bytes.toString("latin1", Math.max(0, bytes.length - 1024)).includes("%%EOF")) {
      return { mimeType: "application/pdf", extension: "pdf" };
    }
    return null;
  }
  const image = sniffImage(bytes);
  return image.ok ? { mimeType: image.image.mimeType, extension: image.image.extension } : null;
}

function cleanName(name: string | undefined, extension: string): string {
  const base = (name ?? "")
    .split(/[\\/]/)
    .pop()!
    .replace(/[^\w .()-]+/g, "")
    .trim()
    .slice(0, 180);
  return base || `attachment.${extension}`;
}

export interface FollowUpQuery {
  from?: Date;
  to?: Date;
  status?: ("OPEN" | "DONE" | "CANCELLED")[];
  assignee?: string;
  overdue?: boolean;
}

/**
 * Notes, follow-ups and private attachments for enquiries, leads, customers and projects (Phase 6, D24).
 * Every call first asks the subject's owning module (through CrmSubjects) whether the caller may see or
 * change the subject, so these records are never more visible than what they are attached to. Changes
 * are audited under the subject. Notes are append-only; attachments are served only through the API.
 */
@Injectable()
export class CrmRecordsService {
  private readonly prisma: PrismaService;
  private readonly authz: AuthzService;
  private readonly audit: AuditService;
  private readonly staff: StaffAccountsService;
  private readonly subjects: CrmSubjects;
  private readonly storage: ObjectStorage;
  private readonly maxBytes: number;

  constructor(
    prisma: PrismaService,
    authz: AuthzService,
    audit: AuditService,
    staff: StaffAccountsService,
    subjects: CrmSubjects,
    @Inject(OBJECT_STORAGE) storage: ObjectStorage,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.prisma = prisma;
    this.authz = authz;
    this.audit = audit;
    this.staff = staff;
    this.subjects = subjects;
    this.storage = storage;
    this.maxBytes = config.media.maxBytes;
  }

  /**
   * The subject's access check. Not holding the subject's permission at any scope is a 403 (nothing is
   * revealed by it); holding it but not for this record is the subject module's 404.
   */
  private subject(principal: Principal, type: SubjectType, mode: "read" | "write") {
    const access = this.subjects.access(type);
    const key = mode === "read" ? access.readKey : access.writeKey;
    if (!this.authz.decide(principal, key).allowed) {
      throw new ApiException(ErrorCode.FORBIDDEN, {
        details: [{ path: "subjectType", message: `needs ${key}`, code: "MISSING_PERMISSION" }],
      });
    }
    return {
      check: (db: Db, id: string) =>
        mode === "read" ? access.read(db, principal, id) : access.write(db, principal, id),
    };
  }

  private who(names: Map<string, string>, id: string | null) {
    return id ? { id, fullName: names.get(id) ?? null } : null;
  }

  // ─── Notes ──────────────────────────────────────────────────────────────────────────────────────

  async notes(principal: Principal, subjectType: SubjectType, subjectId: string) {
    await this.subject(principal, subjectType, "read").check(this.prisma.client, subjectId);
    const rows = await this.prisma.client.crmNote.findMany({
      where: { subjectType, subjectId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 200,
    });
    const names = await this.staff.namesOf(rows.map((row) => row.authorId));
    return rows.map((row) => ({
      id: row.id,
      body: row.body,
      author: this.who(names, row.authorId),
      createdAt: row.createdAt,
    }));
  }

  async addNote(
    principal: Principal,
    context: RequestContext,
    input: { subjectType: SubjectType; subjectId: string; body: string },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      await this.subject(principal, input.subjectType, "write").check(tx, input.subjectId);
      const row = await tx.crmNote.create({
        data: {
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          body: input.body,
          authorId: principal.id,
        },
      });
      await this.audit.record(
        context,
        {
          action: `${input.subjectType}.note_added`,
          targetType: input.subjectType,
          targetId: input.subjectId,
          after: { noteId: row.id, length: input.body.length },
        },
        tx,
      );
    });
    return this.notes(principal, input.subjectType, input.subjectId);
  }

  // ─── Follow-ups ─────────────────────────────────────────────────────────────────────────────────

  private followUpView(row: Prisma.CrmFollowUpGetPayload<object>, names: Map<string, string>, now: Date) {
    return {
      id: row.id,
      subjectType: row.subjectType as SubjectType,
      subjectId: row.subjectId,
      subjectLabel: row.subjectLabel,
      title: row.title,
      notes: row.notes,
      dueAt: row.dueAt,
      assignee: this.who(names, row.assigneeId),
      status: row.status as "OPEN" | "DONE" | "CANCELLED",
      overdue: row.status === "OPEN" && row.dueAt < now,
      outcome: row.outcome,
      completedAt: row.completedAt,
      createdBy: this.who(names, row.createdById),
      createdAt: row.createdAt,
      version: row.version,
    };
  }

  private async followUpViews(rows: Prisma.CrmFollowUpGetPayload<object>[]) {
    const names = await this.staff.namesOf(rows.flatMap((row) => [row.assigneeId, row.createdById]));
    const now = new Date();
    return rows.map((row) => this.followUpView(row, names, now));
  }

  /** The follow-up calendar: GLOBAL sees everyone's; OWNED_RECORD sees the caller's own. */
  async calendar(principal: Principal, query: FollowUpQuery) {
    const filter = this.authz.scopeFilter(principal, "crm.tasks.manage");
    const scope: Prisma.CrmFollowUpWhereInput =
      filter.deny.global || (!filter.allow.global && !filter.allow.ownedBySelf)
        ? { id: { in: [] } }
        : filter.allow.global
          ? filter.deny.ownedBySelf
            ? { NOT: { assigneeId: principal.id } }
            : {}
          : filter.deny.ownedBySelf
            ? { id: { in: [] } }
            : { assigneeId: principal.id };
    const assignee =
      query.assignee === "me"
        ? { assigneeId: principal.id }
        : query.assignee
          ? { assigneeId: query.assignee }
          : {};
    const rows = await this.prisma.client.crmFollowUp.findMany({
      where: {
        AND: [
          scope,
          assignee,
          query.status ? { status: { in: query.status } } : {},
          query.from ? { dueAt: { gte: query.from } } : {},
          query.to ? { dueAt: { lt: query.to } } : {},
          query.overdue ? { status: "OPEN", dueAt: { lt: new Date() } } : {},
        ],
      },
      orderBy: [{ dueAt: "asc" }, { id: "asc" }],
      take: 500,
    });
    return this.followUpViews(rows);
  }

  async followUpsFor(principal: Principal, subjectType: SubjectType, subjectId: string) {
    await this.subject(principal, subjectType, "read").check(this.prisma.client, subjectId);
    const rows = await this.prisma.client.crmFollowUp.findMany({
      where: { subjectType, subjectId },
      orderBy: [{ dueAt: "desc" }, { id: "desc" }],
      take: 200,
    });
    return this.followUpViews(rows);
  }

  /** Overdue and due-soon counts for dashboards, within the caller's follow-up scope. */
  async openCounts(subjectType: SubjectType, subjectIds?: readonly string[]) {
    const now = new Date();
    const where: Prisma.CrmFollowUpWhereInput = {
      subjectType,
      status: "OPEN",
      ...(subjectIds ? { subjectId: { in: [...subjectIds] } } : {}),
    };
    const [open, overdue] = await Promise.all([
      this.prisma.client.crmFollowUp.count({ where }),
      this.prisma.client.crmFollowUp.count({ where: { ...where, dueAt: { lt: now } } }),
    ]);
    return { open, overdue };
  }

  /** Assigning a follow-up to someone else needs crm.tasks.manage over their records (GLOBAL). */
  private async assertAssignable(tx: PrismaTx, principal: Principal, assigneeId: string): Promise<void> {
    if (assigneeId !== principal.id) {
      const decision = this.authz.decide(principal, "crm.tasks.manage", { ownerId: assigneeId });
      if (!decision.allowed) {
        throw new ApiException(ErrorCode.FORBIDDEN, {
          message: "You can only schedule follow-ups for yourself.",
          fields: { assigneeId: "You can only schedule follow-ups for yourself." },
          details: [{ path: "assigneeId", message: "outside your scope", code: "OUT_OF_SCOPE" }],
        });
      }
    }
    if (!(await this.staff.allActive([assigneeId], tx))) {
      throw invalidFields({ assigneeId: "Choose an active staff member." });
    }
  }

  private assertDue(dueAt: Date): void {
    if (dueAt.getTime() < Date.now() - 86_400_000) {
      throw invalidFields({ dueAt: "A follow-up cannot be due more than a day in the past." });
    }
  }

  async createFollowUp(
    principal: Principal,
    context: RequestContext,
    input: {
      subjectType: SubjectType;
      subjectId: string;
      title: string;
      notes?: string | null;
      dueAt: Date;
      assigneeId?: string;
    },
  ) {
    this.assertDue(input.dueAt);
    const row = await this.prisma.client.$transaction(async (tx) => {
      const subject = await this.subject(principal, input.subjectType, "write").check(tx, input.subjectId);
      const assigneeId = input.assigneeId ?? principal.id;
      await this.assertAssignable(tx, principal, assigneeId);
      const created = await tx.crmFollowUp.create({
        data: {
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          subjectLabel: subject.label.slice(0, 200),
          title: input.title,
          notes: input.notes ?? null,
          dueAt: input.dueAt,
          assigneeId,
          createdById: principal.id,
        },
      });
      await this.audit.record(
        context,
        {
          action: `${input.subjectType}.follow_up_scheduled`,
          targetType: input.subjectType,
          targetId: input.subjectId,
          permissionKey: "crm.tasks.manage",
          after: { followUpId: created.id, title: created.title, dueAt: created.dueAt, assigneeId },
        },
        tx,
      );
      return created;
    });
    return (await this.followUpViews([row]))[0]!;
  }

  private async loadFollowUp(tx: PrismaTx, principal: Principal, id: string) {
    const row = await tx.crmFollowUp.findUnique({ where: { id } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    this.authz.assertScope(principal, "crm.tasks.manage", { ownerId: row.assigneeId });
    return row;
  }

  private async changeFollowUp(
    principal: Principal,
    context: RequestContext,
    id: string,
    version: number,
    action: string,
    build: (
      row: Prisma.CrmFollowUpGetPayload<object>,
      tx: PrismaTx,
    ) => Promise<Prisma.CrmFollowUpUncheckedUpdateManyInput>,
    reason?: string | null,
  ) {
    const row = await this.prisma.client.$transaction(async (tx) => {
      const before = await this.loadFollowUp(tx, principal, id);
      if (before.status !== "OPEN") throw invalidTransition(before.status, action.replace(/_/g, " "));
      const data = await build(before, tx);
      const { count } = await tx.crmFollowUp.updateMany({
        where: { id, version },
        data: { ...data, version: { increment: 1 } },
      });
      if (count === 0) throw staleVersion();
      const after = await tx.crmFollowUp.findUniqueOrThrow({ where: { id } });
      await this.audit.record(
        context,
        {
          action: `${before.subjectType}.follow_up_${action}`,
          targetType: before.subjectType,
          targetId: before.subjectId,
          permissionKey: "crm.tasks.manage",
          before: {
            followUpId: id,
            status: before.status,
            dueAt: before.dueAt,
            assigneeId: before.assigneeId,
            title: before.title,
          },
          after: {
            followUpId: id,
            status: after.status,
            dueAt: after.dueAt,
            assigneeId: after.assigneeId,
            title: after.title,
          },
          reason: reason ?? null,
        },
        tx,
      );
      return after;
    });
    return (await this.followUpViews([row]))[0]!;
  }

  updateFollowUp(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { title?: string; notes?: string | null; dueAt?: Date; assigneeId?: string; version: number },
  ) {
    if (input.dueAt) this.assertDue(input.dueAt);
    return this.changeFollowUp(principal, context, id, input.version, "updated", async (before, tx) => {
      if (input.assigneeId && input.assigneeId !== before.assigneeId) {
        await this.assertAssignable(tx, principal, input.assigneeId);
      }
      const { version: _version, ...fields } = input;
      return fields;
    });
  }

  completeFollowUp(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { outcome: string; version: number },
  ) {
    return this.changeFollowUp(
      principal,
      context,
      id,
      input.version,
      "completed",
      async () => ({ status: "DONE", outcome: input.outcome, completedAt: new Date() }),
      input.outcome,
    );
  }

  cancelFollowUp(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { reason: string; version: number },
  ) {
    return this.changeFollowUp(
      principal,
      context,
      id,
      input.version,
      "cancelled",
      async () => ({ status: "CANCELLED", outcome: input.reason, completedAt: new Date() }),
      input.reason,
    );
  }

  // ─── Attachments ────────────────────────────────────────────────────────────────────────────────

  private attachmentView(row: Prisma.CrmAttachmentGetPayload<object>, names: Map<string, string>) {
    return {
      id: row.id,
      subjectType: row.subjectType as SubjectType,
      subjectId: row.subjectId,
      originalName: row.originalName,
      mimeType: row.mimeType,
      byteSize: row.byteSize,
      url: `/api/v1/admin/crm/attachments/${row.id}/file`,
      uploadedBy: this.who(names, row.uploadedById),
      createdAt: row.createdAt,
    };
  }

  async attachments(principal: Principal, subjectType: SubjectType, subjectId: string) {
    await this.subject(principal, subjectType, "read").check(this.prisma.client, subjectId);
    const rows = await this.prisma.client.crmAttachment.findMany({
      where: { subjectType, subjectId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 200,
    });
    const names = await this.staff.namesOf(rows.map((row) => row.uploadedById));
    return rows.map((row) => this.attachmentView(row, names));
  }

  /**
   * Stores a private file. The type comes from the bytes (never the name or Content-Type). The subject
   * is checked before anything is stored; the object is written before the row (an orphan object is
   * harmless, a row without an object is not).
   */
  async upload(
    principal: Principal,
    context: RequestContext,
    input: { subjectType: SubjectType; subjectId: string; bytes: unknown; fileName?: string },
  ) {
    if (!Buffer.isBuffer(input.bytes) || input.bytes.length === 0) {
      throw invalidFields({ file: "Attach a PDF or an image (JPEG, PNG or WebP)." });
    }
    const bytes = input.bytes;
    if (bytes.length > this.maxBytes) throw new ApiException(ErrorCode.PAYLOAD_TOO_LARGE);
    await this.subject(principal, input.subjectType, "write").check(this.prisma.client, input.subjectId);
    const sniffed = sniffAttachment(bytes);
    if (!sniffed)
      throw invalidFields({ file: "Only PDF documents and JPEG, PNG or WebP images are accepted." });
    const now = new Date();
    const id = randomUUID();
    const key = `crm/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${id}.${sniffed.extension}`;
    await this.storage.put(key, bytes, sniffed.mimeType);
    const row = await this.prisma.client.$transaction(async (tx) => {
      // Checked again in the transaction: access may have changed while the bytes were written.
      await this.subject(principal, input.subjectType, "write").check(tx, input.subjectId);
      const created = await tx.crmAttachment.create({
        data: {
          id,
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          storageKey: key,
          mimeType: sniffed.mimeType,
          byteSize: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          originalName: cleanName(input.fileName, sniffed.extension),
          uploadedById: principal.id,
        },
      });
      await this.audit.record(
        context,
        {
          action: `${input.subjectType}.attachment_added`,
          targetType: input.subjectType,
          targetId: input.subjectId,
          after: {
            attachmentId: id,
            mimeType: created.mimeType,
            byteSize: created.byteSize,
            originalName: created.originalName,
          },
        },
        tx,
      );
      return created;
    });
    return this.attachmentView(row, await this.staff.namesOf([principal.id]));
  }

  /** The file, for staff who may see its subject (else 404). */
  async file(principal: Principal, id: string) {
    const row = await this.prisma.client.crmAttachment.findUnique({ where: { id } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    await this.subject(principal, row.subjectType as SubjectType, "read").check(
      this.prisma.client,
      row.subjectId,
    );
    const bytes = await this.storage.get(row.storageKey);
    if (!bytes) throw new ApiException(ErrorCode.NOT_FOUND);
    return { bytes, mimeType: row.mimeType, originalName: row.originalName, sha256: row.sha256 };
  }
}
