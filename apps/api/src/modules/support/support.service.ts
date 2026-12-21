import { Inject, Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import {
  ApiException,
  ErrorCode,
  invalidFields,
  invalidTransition,
  isUniqueViolation,
  staleVersion,
} from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { normaliseEmail, normalisePhone } from "../../common/text/index.js";
import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { type Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { SecurityService } from "../../infrastructure/security/index.js";
import { AuditService } from "../audit/index.js";
import { BookingsService } from "../bookings/index.js";
import { NotificationsService } from "../notifications/index.js";
import { AuthzService } from "../rbac/index.js";
import { StaffAccountsService } from "../users/index.js";
import {
  isOpen,
  MAX_ESCALATION_LEVEL,
  newSupportNumber,
  oneLine,
  type SupportCategory,
  type SupportChannel,
  supportConflict,
  type SupportPriority,
  type SupportStatus,
  ticketRef,
  ticketScopeWhere,
} from "./support-rules.js";

type TicketRow = Prisma.SupportTicketGetPayload<object>;
type Db = PrismaTx | PrismaService["client"];
type HistoryAction = "CREATED" | "STATUS" | "PRIORITY" | "ASSIGNED" | "ESCALATED";

export interface TicketListQuery extends PageQuery {
  q?: string;
  status?: SupportStatus[];
  priority?: SupportPriority[];
  category?: SupportCategory[];
  channel?: SupportChannel[];
  assignee?: string;
  escalated?: boolean;
}

export interface CustomerIntake {
  name: string;
  email?: string | undefined;
  phone?: string | undefined;
  subject: string;
  category: SupportCategory;
  message: string;
}

export interface StaffIntake extends CustomerIntake {
  channel: "PHONE" | "EMAIL" | "WALK_IN";
  priority: SupportPriority;
  orderReference?: string | undefined;
  assigneeId?: string | undefined;
}

/** Customer-raised tickets per contact per hour (the contact form is public; D27). */
const CUSTOMER_HOURLY_LIMIT = 5;

/** What the customer sees: never internal notes, staff names, assignment or escalation. */
function publicView(row: TicketRow, messages: readonly Prisma.SupportTicketMessageGetPayload<object>[]) {
  return {
    number: row.number,
    subject: row.subject,
    category: row.category,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolution: row.resolution,
    orderReference: row.orderReference,
    messages: messages
      .filter((message) => message.kind !== "INTERNAL_NOTE")
      .map((message) => ({
        from: message.kind === "CUSTOMER_MESSAGE" ? "CUSTOMER" : "SUPPORT",
        body: message.body,
        createdAt: message.createdAt.toISOString(),
      })),
  };
}

function staffView(row: TicketRow, names: Map<string, string>) {
  const person = (id: string | null) => (id ? { id, fullName: names.get(id) ?? null } : null);
  return {
    id: row.id,
    number: row.number,
    subject: row.subject,
    category: row.category,
    priority: row.priority,
    status: row.status,
    channel: row.channel,
    customer: { name: row.customerName, email: row.customerEmail, phone: row.customerPhone },
    orderId: row.orderId,
    orderReference: row.orderReference,
    eventId: row.eventId,
    assignee: person(row.assigneeId),
    createdBy: person(row.createdById),
    escalation: {
      level: row.escalationLevel,
      escalatedAt: row.escalatedAt?.toISOString() ?? null,
      escalatedBy: person(row.escalatedById),
      reason: row.escalationReason,
    },
    firstResponseAt: row.firstResponseAt?.toISOString() ?? null,
    lastCustomerMessageAt: row.lastCustomerMessageAt?.toISOString() ?? null,
    lastStaffReplyAt: row.lastStaffReplyAt?.toISOString() ?? null,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolution: row.resolution,
    closedAt: row.closedAt?.toISOString() ?? null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function snapshot(row: TicketRow): Record<string, unknown> {
  return {
    status: row.status,
    priority: row.priority,
    assigneeId: row.assigneeId,
    escalationLevel: row.escalationLevel,
  };
}

/**
 * Customer support (Phase 9, D27): tickets raised by customers (the website's contact form, or from a
 * booking with its access token) and by staff (phone, e-mail, walk-in); public replies, internal notes,
 * assignment, priority, manual escalation to a supervisor and resolution. No SLA timers until the
 * founder sets targets. Customers reply through the API (their ticket token), not by e-mail.
 *
 * Scope (ADR-007): ASSIGNED_LEAD = assigned to me; OWNED_RECORD = I recorded it. Out of scope is a 404.
 * Contact details are shown only to staff who may read the ticket; logs and audit carry no message text.
 */
@Injectable()
export class SupportService {
  private readonly prisma: PrismaService;
  private readonly config: AppConfig;
  private readonly security: SecurityService;
  private readonly audit: AuditService;
  private readonly authz: AuthzService;
  private readonly staff: StaffAccountsService;
  private readonly bookings: BookingsService;
  private readonly notifications: NotificationsService;

  constructor(
    prisma: PrismaService,
    @Inject(APP_CONFIG) config: AppConfig,
    security: SecurityService,
    audit: AuditService,
    authz: AuthzService,
    staff: StaffAccountsService,
    bookings: BookingsService,
    notifications: NotificationsService,
  ) {
    this.prisma = prisma;
    this.config = config;
    this.security = security;
    this.audit = audit;
    this.authz = authz;
    this.staff = staff;
    this.bookings = bookings;
    this.notifications = notifications;
  }

  // ─── Customers ────────────────────────────────────────────────────────────────────────────────────

  /** The website's contact form. Returns the ticket and its access token (shown once, never stored). */
  async createFromForm(context: RequestContext, input: CustomerIntake) {
    const contact = this.contact(input.email, input.phone);
    await this.assertCustomerRate(contact);
    const row = await this.createTicket(context, {
      channel: "WEB_FORM",
      name: input.name,
      contact,
      subject: input.subject,
      category: input.category,
      priority: "NORMAL",
      message: input.message,
      link: null,
      assigneeId: null,
      staffId: null,
    });
    return this.publicResult(row);
  }

  /** A request about a booking, proven by the booking's access token: the buyer's details come from it. */
  async createFromBooking(
    context: RequestContext,
    reference: string,
    bookingToken: string | undefined,
    input: { subject: string; category: SupportCategory; message: string },
  ) {
    const booking = await this.bookings.supportContextForBuyer(reference, bookingToken);
    const contact = { email: normaliseEmail(booking.buyerEmail), phone: normalisePhone(booking.buyerPhone) };
    await this.assertCustomerRate(contact);
    const row = await this.createTicket(context, {
      channel: "BOOKING",
      name: booking.buyerName,
      contact,
      subject: input.subject,
      category: input.category,
      priority: "NORMAL",
      message: input.message,
      link: { orderId: booking.orderId, reference: booking.reference, eventId: booking.eventId },
      assigneeId: null,
      staffId: null,
    });
    return this.publicResult(row);
  }

  async publicDetail(number: string, token: string | undefined) {
    const row = await this.byToken(number, token);
    return publicView(row, await this.thread(row.id));
  }

  /** The customer writes again. A resolved ticket reopens; a closed one needs a new request. */
  async publicMessage(context: RequestContext, number: string, token: string | undefined, body: string) {
    const found = await this.byToken(number, token);
    await this.prisma.client.$transaction(async (tx) => {
      const row = await this.lock(tx, found.id);
      if (row.status === "CLOSED")
        throw supportConflict("TICKET_CLOSED", "This request is closed. Please raise a new one.", "status");
      const now = new Date();
      await tx.supportTicketMessage.create({ data: { ticketId: row.id, kind: "CUSTOMER_MESSAGE", body } });
      const next: SupportStatus = row.status === "NEW" ? "NEW" : "OPEN";
      await tx.supportTicket.update({
        where: { id: row.id },
        data: {
          status: next,
          lastCustomerMessageAt: now,
          ...(row.status === "RESOLVED" ? { resolvedAt: null, resolution: null } : {}),
          version: { increment: 1 },
        },
      });
      if (next !== row.status) await this.history(tx, row.id, "STATUS", row.status, next, null, null);
      await this.audit.record(
        context,
        { action: "support.customer_message", targetType: "support_ticket", targetId: row.id },
        tx,
      );
    });
    return this.publicDetail(number, token);
  }

  // ─── Staff: reading ───────────────────────────────────────────────────────────────────────────────

  async list(principal: Principal, query: TicketListQuery) {
    const parts: Prisma.SupportTicketWhereInput[] = [
      ticketScopeWhere(
        this.authz.scopeFilter(principal, "support.tickets.read"),
        principal,
      ) as Prisma.SupportTicketWhereInput,
    ];
    if (query.status?.length) parts.push({ status: { in: query.status } });
    if (query.priority?.length) parts.push({ priority: { in: query.priority } });
    if (query.category?.length) parts.push({ category: { in: query.category } });
    if (query.channel?.length) parts.push({ channel: { in: query.channel } });
    if (query.assignee === "me") parts.push({ assigneeId: principal.id });
    else if (query.assignee === "unassigned") parts.push({ assigneeId: null });
    else if (query.assignee) parts.push({ assigneeId: query.assignee });
    if (query.escalated === true) parts.push({ escalationLevel: { gt: 0 } });
    if (query.escalated === false) parts.push({ escalationLevel: 0 });
    if (query.q) {
      const q = query.q.trim();
      parts.push({
        OR: [
          { number: { equals: q.toUpperCase() } },
          { orderReference: { equals: q.toUpperCase() } },
          { subject: { contains: q, mode: "insensitive" } },
          { customerName: { contains: q, mode: "insensitive" } },
          { customerEmail: { equals: q.toLowerCase() } },
        ],
      });
    }
    const where: Prisma.SupportTicketWhereInput = { AND: parts };
    const [rows, total] = await Promise.all([
      this.prisma.client.supportTicket.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.supportTicket.count({ where }),
    ]);
    const names = await this.staff.namesOf(rows.flatMap((row) => [row.assigneeId, row.createdById]));
    return { items: rows.map((row) => staffView(row, names)), total };
  }

  /** Counts for the inbox header, within the caller's scope. */
  async summary(principal: Principal) {
    const scope = ticketScopeWhere(
      this.authz.scopeFilter(principal, "support.tickets.read"),
      principal,
    ) as Prisma.SupportTicketWhereInput;
    const open = { AND: [scope, { status: { in: ["NEW", "OPEN", "WAITING_ON_CUSTOMER"] } }] };
    const [unassigned, mine, escalated, urgent, all] = await Promise.all([
      this.prisma.client.supportTicket.count({ where: { AND: [open, { assigneeId: null }] } }),
      this.prisma.client.supportTicket.count({ where: { AND: [open, { assigneeId: principal.id }] } }),
      this.prisma.client.supportTicket.count({ where: { AND: [open, { escalationLevel: { gt: 0 } }] } }),
      this.prisma.client.supportTicket.count({ where: { AND: [open, { priority: "URGENT" }] } }),
      this.prisma.client.supportTicket.count({ where: open }),
    ]);
    return { open: all, unassigned, mine, escalated, urgent };
  }

  async detail(principal: Principal, id: string) {
    const row = await this.loadScoped(this.prisma.client, principal, id, "support.tickets.read");
    const [messages, history, communications] = await Promise.all([
      this.thread(id),
      this.prisma.client.supportTicketHistory.findMany({
        where: { ticketId: id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      this.notifications.forSource("support_ticket", id),
    ]);
    const names = await this.staff.namesOf([
      row.assigneeId,
      row.createdById,
      row.escalatedById,
      ...messages.map((message) => message.authorStaffId),
      ...history.map((entry) => entry.actorStaffId),
    ]);
    return {
      ticket: staffView(row, names),
      messages: messages.map((message) => ({
        id: message.id,
        kind: message.kind,
        body: message.body,
        author: message.authorStaffId
          ? { id: message.authorStaffId, fullName: names.get(message.authorStaffId) ?? null }
          : null,
        notificationMessageId: message.notificationMessageId,
        createdAt: message.createdAt.toISOString(),
      })),
      history: history.map((entry) => ({
        id: entry.id,
        action: entry.action,
        fromValue: entry.fromValue,
        toValue: entry.toValue,
        actorType: entry.actorType,
        actor: entry.actorStaffId
          ? { id: entry.actorStaffId, fullName: names.get(entry.actorStaffId) ?? null }
          : null,
        reason: entry.reason,
        createdAt: entry.createdAt.toISOString(),
      })),
      // E-mails sent about this ticket: status and masked address only (D27).
      communications,
    };
  }

  /** Active staff to assign or escalate to. */
  assignees() {
    return this.staff.activeDirectory();
  }

  // ─── Staff: changes ───────────────────────────────────────────────────────────────────────────────

  async create(principal: Principal, context: RequestContext, input: StaffIntake) {
    const contact = this.contact(input.email, input.phone);
    let link: { orderId: string; reference: string; eventId: string } | null = null;
    if (input.orderReference) {
      link = await this.bookings.supportLinkForStaff(input.orderReference);
      if (!link) throw invalidFields({ orderReference: "No booking has this reference." });
    }
    if (input.assigneeId && !(await this.staff.allActive([input.assigneeId])))
      throw invalidFields({ assigneeId: "Choose an active staff member." });
    const row = await this.createTicket(context, {
      channel: input.channel,
      name: input.name,
      contact,
      subject: input.subject,
      category: input.category,
      priority: input.priority,
      message: input.message,
      link,
      assigneeId: input.assigneeId ?? null,
      staffId: principal.id,
    });
    return this.detail(principal, row.id);
  }

  /** A reply the customer sees (and is e-mailed). The ticket then waits on the customer. */
  async reply(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { body: string; version: number },
  ) {
    await this.change(principal, context, id, "support.tickets.reply", input.version, async (tx, row) => {
      if (!isOpen(row.status)) throw invalidTransition(row.status, "reply");
      const now = new Date();
      const [emailId] = row.customerEmail
        ? await this.notifications.notify(
            {
              templateKey: "support.reply",
              to: { EMAIL: row.customerEmail },
              variables: {
                customerName: oneLine(row.customerName, 160),
                number: row.number,
                subject: oneLine(row.subject, 200),
                message: input.body,
              },
              source: { type: "support_ticket", id: row.id },
            },
            tx,
          )
        : [];
      await tx.supportTicketMessage.create({
        data: {
          ticketId: row.id,
          kind: "PUBLIC_REPLY",
          authorStaffId: principal.id,
          body: input.body,
          notificationMessageId: emailId ?? null,
        },
      });
      if (row.status !== "WAITING_ON_CUSTOMER")
        await this.history(tx, row.id, "STATUS", row.status, "WAITING_ON_CUSTOMER", principal.id, null);
      return {
        data: {
          status: "WAITING_ON_CUSTOMER",
          firstResponseAt: row.firstResponseAt ?? now,
          lastStaffReplyAt: now,
        },
        audit: { action: "support.replied" },
      };
    });
    return this.detail(principal, id);
  }

  /** An internal note: staff only, never shown or sent to the customer. */
  async note(principal: Principal, context: RequestContext, id: string, input: { body: string }) {
    await this.prisma.client.$transaction(async (tx) => {
      const row = await this.loadScoped(tx, principal, id, "support.tickets.reply");
      await tx.supportTicketMessage.create({
        data: { ticketId: row.id, kind: "INTERNAL_NOTE", authorStaffId: principal.id, body: input.body },
      });
      await this.audit.record(
        context,
        {
          action: "support.note_added",
          targetType: "support_ticket",
          targetId: row.id,
          permissionKey: "support.tickets.reply",
        },
        tx,
      );
    });
    return this.detail(principal, id);
  }

  async assign(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { assigneeId: string | null; version: number },
  ) {
    await this.change(principal, context, id, "support.tickets.manage", input.version, async (tx, row) => {
      if (!isOpen(row.status)) throw invalidTransition(row.status, "assign");
      if (input.assigneeId && !(await this.staff.allActive([input.assigneeId], tx)))
        throw invalidFields({ assigneeId: "Choose an active staff member." });
      if (row.assigneeId === input.assigneeId) return null;
      await this.history(tx, row.id, "ASSIGNED", row.assigneeId, input.assigneeId, principal.id, null);
      const opened = row.status === "NEW" && input.assigneeId !== null;
      if (opened) await this.history(tx, row.id, "STATUS", "NEW", "OPEN", principal.id, null);
      return {
        data: { assigneeId: input.assigneeId, ...(opened ? { status: "OPEN" } : {}) },
        audit: { action: "support.assigned" },
      };
    });
    return this.afterHandOver(principal, id);
  }

  async setStatus(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { status: "OPEN" | "WAITING_ON_CUSTOMER"; version: number },
  ) {
    await this.change(principal, context, id, "support.tickets.manage", input.version, async (tx, row) => {
      if (!isOpen(row.status)) throw invalidTransition(row.status, "status");
      if (row.status === input.status) return null;
      await this.history(tx, row.id, "STATUS", row.status, input.status, principal.id, null);
      return { data: { status: input.status }, audit: { action: "support.status_changed" } };
    });
    return this.detail(principal, id);
  }

  async setPriority(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { priority: SupportPriority; version: number; reason?: string | undefined },
  ) {
    await this.change(principal, context, id, "support.tickets.manage", input.version, async (tx, row) => {
      if (!isOpen(row.status)) throw invalidTransition(row.status, "priority");
      if (row.priority === input.priority) return null;
      await this.history(
        tx,
        row.id,
        "PRIORITY",
        row.priority,
        input.priority,
        principal.id,
        input.reason ?? null,
      );
      return {
        data: { priority: input.priority },
        audit: { action: "support.priority_changed", reason: input.reason ?? null },
      };
    });
    return this.detail(principal, id);
  }

  /**
   * Manual escalation to a supervisor (D27): one level up (at most 5), assigned to them, and they are
   * e-mailed. Which staff are supervisors is the founder's call (roles), so any active staff member
   * may be chosen; the reason is required and audited.
   */
  async escalate(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { toStaffId: string; reason: string; version: number },
  ) {
    await this.change(principal, context, id, "support.tickets.escalate", input.version, async (tx, row) => {
      if (!isOpen(row.status)) throw invalidTransition(row.status, "escalate");
      if (row.escalationLevel >= MAX_ESCALATION_LEVEL)
        throw supportConflict(
          "ESCALATION_LIMIT",
          "This ticket is already at the highest escalation level.",
          "escalation",
        );
      if (input.toStaffId === principal.id)
        throw invalidFields({ toStaffId: "Escalate to someone else (a supervisor)." });
      const target = await this.staff.activeContact(input.toStaffId, tx);
      if (!target) throw invalidFields({ toStaffId: "Choose an active staff member." });
      const now = new Date();
      const level = row.escalationLevel + 1;
      await this.history(
        tx,
        row.id,
        "ESCALATED",
        String(row.escalationLevel),
        String(level),
        principal.id,
        input.reason,
      );
      if (row.assigneeId !== target.id)
        await this.history(tx, row.id, "ASSIGNED", row.assigneeId, target.id, principal.id, null);
      const priority: SupportPriority = row.priority === "URGENT" ? "URGENT" : "HIGH";
      if (priority !== row.priority)
        await this.history(tx, row.id, "PRIORITY", row.priority, priority, principal.id, "Escalated.");
      await this.notifications.notify(
        {
          templateKey: "support.ticket_escalated",
          to: { EMAIL: target.email },
          variables: {
            number: row.number,
            subject: oneLine(row.subject, 200),
            priority,
            reason: oneLine(input.reason, 500),
            link: `${this.config.adminWebBaseUrl}/support/${row.id}`,
          },
          dedupeKey: `support.ticket_escalated:${row.id}:${level}`,
          source: { type: "support_ticket", id: row.id },
        },
        tx,
      );
      return {
        data: {
          escalationLevel: level,
          escalatedAt: now,
          escalatedById: principal.id,
          escalationReason: input.reason,
          assigneeId: target.id,
          priority,
          ...(row.status === "NEW" ? { status: "OPEN" } : {}),
        },
        audit: { action: "support.escalated", reason: input.reason },
      };
    });
    return this.afterHandOver(principal, id);
  }

  async resolve(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { resolution: string; version: number },
  ) {
    await this.change(principal, context, id, "support.tickets.manage", input.version, async (tx, row) => {
      if (!isOpen(row.status)) throw invalidTransition(row.status, "resolve");
      await this.history(tx, row.id, "STATUS", row.status, "RESOLVED", principal.id, null);
      if (row.customerEmail) {
        await this.notifications.notify(
          {
            templateKey: "support.ticket_resolved",
            to: { EMAIL: row.customerEmail },
            variables: {
              customerName: oneLine(row.customerName, 160),
              number: row.number,
              subject: oneLine(row.subject, 200),
              resolution: input.resolution,
            },
            source: { type: "support_ticket", id: row.id },
          },
          tx,
        );
      }
      return {
        data: { status: "RESOLVED", resolvedAt: new Date(), resolution: input.resolution },
        audit: { action: "support.resolved" },
      };
    });
    return this.detail(principal, id);
  }

  async close(principal: Principal, context: RequestContext, id: string, input: { version: number }) {
    await this.change(principal, context, id, "support.tickets.manage", input.version, async (tx, row) => {
      if (row.status !== "RESOLVED") throw invalidTransition(row.status, "close");
      await this.history(tx, row.id, "STATUS", row.status, "CLOSED", principal.id, null);
      return { data: { status: "CLOSED", closedAt: new Date() }, audit: { action: "support.closed" } };
    });
    return this.detail(principal, id);
  }

  async reopen(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { reason: string; version: number },
  ) {
    await this.change(principal, context, id, "support.tickets.manage", input.version, async (tx, row) => {
      if (row.status !== "RESOLVED" && row.status !== "CLOSED") throw invalidTransition(row.status, "reopen");
      await this.history(tx, row.id, "STATUS", row.status, "OPEN", principal.id, input.reason);
      return {
        data: { status: "OPEN", resolvedAt: null, resolution: null, closedAt: null },
        audit: { action: "support.reopened", reason: input.reason },
      };
    });
    return this.detail(principal, id);
  }

  /**
   * After an assignment or escalation the ticket may have left the caller's scope (handed to someone
   * else): then they get a short receipt instead of a 404, and the admin panel returns to the inbox.
   */
  private async afterHandOver(principal: Principal, id: string) {
    const row = await this.prisma.client.supportTicket.findUniqueOrThrow({ where: { id } });
    if (this.authz.decide(principal, "support.tickets.read", ticketRef(row)).allowed)
      return { outOfScope: false, ...(await this.detail(principal, id)) };
    return { outOfScope: true, ticket: { id: row.id, number: row.number, status: row.status } };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────────────────────────────

  /**
   * One staff change: lock, scope check, version check, the step's own rules, then the update, its
   * audit entry and a version bump, all in one transaction. A step that changes nothing returns null.
   */
  private async change(
    principal: Principal,
    context: RequestContext,
    id: string,
    permission: string,
    version: number,
    step: (
      tx: PrismaTx,
      row: TicketRow,
    ) => Promise<{
      data: Prisma.SupportTicketUncheckedUpdateInput;
      audit: { action: string; reason?: string | null };
    } | null>,
  ): Promise<void> {
    await this.prisma.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await this.loadScoped(tx, principal, id, permission);
      if (row.version !== version) throw staleVersion();
      const result = await step(tx, row);
      if (!result) return;
      const updated = await tx.supportTicket.update({
        where: { id: row.id },
        data: { ...result.data, version: { increment: 1 } },
      });
      await this.audit.record(
        context,
        {
          action: result.audit.action,
          targetType: "support_ticket",
          targetId: row.id,
          permissionKey: permission,
          before: snapshot(row),
          after: snapshot(updated),
          reason: result.audit.reason ?? null,
        },
        tx,
      );
    });
  }

  private async loadScoped(db: Db, principal: Principal, id: string, permission: string): Promise<TicketRow> {
    const row = await db.supportTicket.findUnique({ where: { id } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    const ref = ticketRef(row);
    this.authz.assertScope(principal, "support.tickets.read", ref);
    if (permission !== "support.tickets.read") this.authz.assertScope(principal, permission, ref);
    return row;
  }

  private async lock(tx: PrismaTx, id: string): Promise<TicketRow> {
    await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${id}::uuid FOR UPDATE`;
    return tx.supportTicket.findUniqueOrThrow({ where: { id } });
  }

  private thread(ticketId: string) {
    return this.prisma.client.supportTicketMessage.findMany({
      where: { ticketId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  }

  private async history(
    tx: PrismaTx,
    ticketId: string,
    action: HistoryAction,
    from: string | null,
    to: string | null,
    staffId: string | null,
    reason: string | null,
  ): Promise<void> {
    await tx.supportTicketHistory.create({
      data: {
        ticketId,
        action,
        fromValue: from,
        toValue: to,
        actorType: staffId ? "STAFF" : "CUSTOMER",
        actorStaffId: staffId,
        reason,
      },
    });
  }

  /** A wrong token and an unknown number look the same: a ticket's existence is not revealed. */
  private async byToken(number: string, token: string | undefined): Promise<TicketRow> {
    const row = await this.prisma.client.supportTicket.findUnique({ where: { number } });
    if (!row || !this.security.verifySupportAccessToken(row.id, token))
      throw new ApiException(ErrorCode.NOT_FOUND);
    return row;
  }

  private contact(email: string | undefined, phone: string | undefined) {
    const normalisedEmail = email ? normaliseEmail(email) : null;
    const normalisedPhone = phone ? normalisePhone(phone) : null;
    if (phone && !normalisedPhone) throw invalidFields({ phone: "Enter a valid phone number." });
    if (!normalisedEmail && !normalisedPhone)
      throw invalidFields({ email: "Give an e-mail address or a phone number." });
    return { email: normalisedEmail, phone: normalisedPhone };
  }

  /** The public intake is rate limited per IP by the controller and per contact here (spam, D27). */
  private async assertCustomerRate(contact: { email: string | null; phone: string | null }): Promise<void> {
    const since = new Date(Date.now() - 3_600_000);
    const who: Prisma.SupportTicketWhereInput[] = [];
    if (contact.email) who.push({ customerEmail: contact.email });
    if (contact.phone) who.push({ customerPhone: contact.phone });
    const recent = await this.prisma.client.supportTicket.count({
      where: { createdAt: { gte: since }, createdById: null, OR: who },
    });
    if (recent >= CUSTOMER_HOURLY_LIMIT)
      throw new ApiException(ErrorCode.RATE_LIMITED, {
        message: "You have raised several requests in the last hour. Please wait before raising another.",
      });
  }

  private async createTicket(
    context: RequestContext,
    input: {
      channel: SupportChannel;
      name: string;
      contact: { email: string | null; phone: string | null };
      subject: string;
      category: SupportCategory;
      priority: SupportPriority;
      message: string;
      link: { orderId: string; reference: string; eventId: string } | null;
      assigneeId: string | null;
      staffId: string | null;
    },
  ): Promise<TicketRow> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.prisma.client.$transaction(async (tx) => {
          const now = new Date();
          const status: SupportStatus = input.assigneeId ? "OPEN" : "NEW";
          const row = await tx.supportTicket.create({
            data: {
              number: newSupportNumber(),
              subject: input.subject,
              category: input.category,
              priority: input.priority,
              status,
              channel: input.channel,
              customerName: input.name,
              customerEmail: input.contact.email,
              customerPhone: input.contact.phone,
              orderId: input.link?.orderId ?? null,
              orderReference: input.link?.reference ?? null,
              eventId: input.link?.eventId ?? null,
              assigneeId: input.assigneeId,
              createdById: input.staffId,
              lastCustomerMessageAt: input.staffId ? null : now,
            },
          });
          // The customer's words: their own message, or what staff took down on their behalf (the
          // history records who created the ticket).
          await tx.supportTicketMessage.create({
            data: { ticketId: row.id, kind: "CUSTOMER_MESSAGE", body: input.message },
          });
          await this.history(tx, row.id, "CREATED", null, status, input.staffId, null);
          if (input.assigneeId)
            await this.history(tx, row.id, "ASSIGNED", null, input.assigneeId, input.staffId, null);
          if (row.customerEmail) {
            await this.notifications.notify(
              {
                templateKey: "support.ticket_received",
                to: { EMAIL: row.customerEmail },
                variables: {
                  customerName: oneLine(row.customerName, 160),
                  number: row.number,
                  subject: oneLine(row.subject, 200),
                },
                dedupeKey: `support.ticket_received:${row.id}`,
                source: { type: "support_ticket", id: row.id },
              },
              tx,
            );
          }
          await this.audit.record(
            context,
            {
              action: "support.ticket_created",
              targetType: "support_ticket",
              targetId: row.id,
              permissionKey: input.staffId ? "support.tickets.create" : null,
              after: { ...snapshot(row), channel: row.channel, orderReference: row.orderReference },
            },
            tx,
          );
          return row;
        });
      } catch (error) {
        if (attempt < 3 && isUniqueViolation(error)) continue;
        throw error;
      }
    }
  }

  private async publicResult(row: TicketRow) {
    return {
      ticket: publicView(row, await this.thread(row.id)),
      accessToken: this.security.supportAccessToken(row.id),
    };
  }
}
