import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import { DomainEventBus } from "../../common/events/index.js";
import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { EmailService } from "../../infrastructure/email/index.js";
import { PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import {
  generateToken,
  getDummyHash,
  hashPassword,
  looksLikeToken,
  needsRehash,
  SecurityService,
  type TokenKind,
  verifyPassword,
} from "../../infrastructure/security/index.js";
import { AuditService } from "../audit/index.js";
import { normaliseEmail, publicStaff, StaffAccountsService, StaffAdminService } from "../users/index.js";
import { type IssuedTokens, StaffSessionsService } from "./staff-sessions.service.js";

/**
 * Token lifetimes not fixed by ADR-006. These are proposed defaults recorded in D22 for founder review;
 * they are not financial limits or permissions.
 */
export const PASSWORD_RESET_TTL_MS = 30 * 60_000;
export const INVITATION_TTL_MS = 72 * 60 * 60_000;


/** Password rule (proposed in D22; NIST SP 800-63B style: length, no composition rules). */
export const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters")
  .max(128, "Use at most 128 characters");

type AuthTokenPurpose = "INVITE" | "PASSWORD_RESET";

const TOKEN_KIND: Record<AuthTokenPurpose, TokenKind> = {
  INVITE: "invitation",
  PASSWORD_RESET: "passwordReset",
};

/** Password-only sign-in (D31: staff MFA removed by founder decision, reversing ADR-006 §5). */
export interface LoginResult {
  readonly status: "AUTHENTICATED";
  readonly tokens: IssuedTokens;
}

const invalidCredentials = () => new ApiException(ErrorCode.INVALID_CREDENTIALS);
const invalidToken = () => new ApiException(ErrorCode.INVALID_TOKEN);

/**
 * Staff authentication (ADR-006, accepted for staff in D22): password sign-in with Argon2id (no second
 * factor since D31), opaque rotating sessions, password reset, invitation-only onboarding, and the
 * admin actions on another account's sessions. Anti-enumeration: an unknown e-mail, a wrong password, a locked
 * account and an inactive account all give the same INVALID_CREDENTIALS answer.
 */
@Injectable()
export class StaffAuthService implements OnModuleInit {
  private readonly logger = new Logger(StaffAuthService.name);
  private readonly config: AppConfig;
  private readonly prisma: PrismaService;
  private readonly security: SecurityService;
  private readonly email: EmailService;
  private readonly sessions: StaffSessionsService;
  private readonly accounts: StaffAccountsService;
  private readonly staffAdmin: StaffAdminService;
  private readonly audit: AuditService;
  private readonly events: DomainEventBus;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    prisma: PrismaService,
    security: SecurityService,
    email: EmailService,
    sessions: StaffSessionsService,
    accounts: StaffAccountsService,
    staffAdmin: StaffAdminService,
    audit: AuditService,
    events: DomainEventBus,
  ) {
    this.config = config;
    this.prisma = prisma;
    this.security = security;
    this.email = email;
    this.sessions = sessions;
    this.accounts = accounts;
    this.staffAdmin = staffAdmin;
    this.audit = audit;
    this.events = events;
  }

  /** ADR-006 §7: any role, override, scope, status or department change revokes the staff member's sessions. */
  onModuleInit(): void {
    this.events.subscribe("staff.access-changed", async (event) => {
      await this.sessions.revokeAll(event.staffIds, event.reason);
    });
  }

  // ── Sign-in ─────────────────────────────────────────────────────────────────────────────────────────

  async login(context: RequestContext, input: { email: string; password: string }): Promise<LoginResult> {
    const account = await this.accounts.findByEmail(input.email);
    const usable = account?.passwordHash && account.status === "ACTIVE" ? account : null;
    // Always run one Argon2id verification, so response time does not reveal whether the account exists.
    const passwordOk = await verifyPassword(input.password, usable?.passwordHash ?? (await getDummyHash()));

    if (!usable || !account) {
      await this.audit.record(context, {
        action: "auth.login_failed",
        targetType: "staff",
        targetId: account?.id ?? null,
        actorStaffId: null,
        outcome: "FAILURE",
        after: { reason: account ? "ACCOUNT_NOT_ACTIVE" : "UNKNOWN_ACCOUNT" },
      });
      throw invalidCredentials();
    }
    if (usable.lockedUntil && usable.lockedUntil > new Date()) {
      await this.audit.record(context, {
        action: "auth.login_failed",
        targetType: "staff",
        targetId: usable.id,
        actorStaffId: usable.id,
        outcome: "FAILURE",
        after: { reason: "LOCKED" },
      });
      throw invalidCredentials();
    }
    if (!passwordOk) {
      const locked = await this.accounts.recordFailedLogin(usable.id);
      await this.audit.record(context, {
        action: locked ? "auth.account_locked" : "auth.login_failed",
        targetType: "staff",
        targetId: usable.id,
        actorStaffId: usable.id,
        outcome: "FAILURE",
        after: { reason: "BAD_PASSWORD" },
      });
      throw invalidCredentials();
    }
    if (needsRehash(usable.passwordHash!)) {
      await this.accounts.rehashPassword(usable.id, await hashPassword(input.password));
    }

    return { status: "AUTHENTICATED", tokens: await this.completeSignIn(context, usable.id, "PASSWORD") };
  }

  async refresh(context: RequestContext, refreshToken: string): Promise<IssuedTokens> {
    const outcome = await this.sessions.refresh(refreshToken);
    if (outcome.kind === "issued") return outcome.tokens;
    if (outcome.kind === "reuse") {
      this.logger.warn({ sessionId: outcome.sessionId }, "refresh token reuse: session revoked");
      await this.audit.record(context, {
        action: "auth.refresh_reuse_detected",
        targetType: "session",
        targetId: outcome.sessionId,
        actorStaffId: outcome.staffId,
        outcome: "DENIED",
      });
    }
    throw new ApiException(ErrorCode.SESSION_EXPIRED);
  }

  async logout(principal: Principal, context: RequestContext): Promise<{ loggedOut: true }> {
    if (principal.sessionId) await this.sessions.revoke(principal.sessionId, "LOGOUT");
    await this.audit.record(context, {
      action: "auth.logout",
      targetType: "session",
      targetId: principal.sessionId ?? null,
    });
    return { loggedOut: true };
  }

  async currentSession(principal: Principal) {
    const account = await this.accounts.findById(principal.id);
    const session = principal.sessionId
      ? await this.sessions.findSession(principal.id, principal.sessionId)
      : null;
    if (!account || !session) throw new ApiException(ErrorCode.UNAUTHENTICATED);
    return {
      staff: publicStaff(account),
      isSuperAdmin: principal.isSuperAdmin,
      roleKeys: principal.roleKeys,
      permissions: [...principal.permissions].sort(),
      session: {
        id: session.id,
        accessExpiresAt: session.accessExpiresAt,
        idleExpiresAt: session.idleExpiresAt,
        absoluteExpiresAt: session.absoluteExpiresAt,
      },
    };
  }

  // ── Passwords ───────────────────────────────────────────────────────────────────────────────────────

  /** Always answers the same way, whether or not the e-mail belongs to an account (anti-enumeration). */
  async forgotPassword(context: RequestContext, input: { email: string }): Promise<{ accepted: true }> {
    const account = await this.accounts.findByEmail(input.email);
    if (account?.status === "ACTIVE" && account.passwordHash) {
      const { token } = await this.prisma.client.$transaction(async (tx) => {
        await this.retireAuthTokens(tx, account.id, "PASSWORD_RESET");
        return this.issueAuthToken(tx, account.id, "PASSWORD_RESET", PASSWORD_RESET_TTL_MS);
      });
      await this.audit.record(context, {
        action: "auth.password_reset_requested",
        targetType: "staff",
        targetId: account.id,
        actorStaffId: null,
      });
      await this.sendEmail({
        to: account.email,
        template: "staff-password-reset",
        subject: "Reset your Last Promise Events admin password",
        text: `A password reset was requested for your admin account.\n\nReset it here (valid for ${PASSWORD_RESET_TTL_MS / 60_000} minutes):\n${this.link("/reset-password", token)}\n\nIf you did not ask for this, ignore this message: your password has not changed.`,
      });
    }
    return { accepted: true };
  }

  /** Sets a new password from a reset link. Every session is revoked (ADR-006 §7). */
  async resetPassword(
    context: RequestContext,
    input: { token: string; password: string },
  ): Promise<{ reset: true }> {
    const record = await this.findAuthToken(input.token, "PASSWORD_RESET");
    if (!record || record.staff.status !== "ACTIVE") throw invalidToken();
    this.assertPasswordAllowed(input.password, record.staff.email);
    const passwordHash = await hashPassword(input.password);
    await this.prisma.client.$transaction(async (tx) => {
      const consumed = await tx.staffAuthToken.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) throw invalidToken();
      await this.accounts.setPassword(tx, record.staffId, passwordHash);
      await this.sessions.revokeAll([record.staffId], "PASSWORD_RESET", tx);
      await this.audit.record(
        context,
        {
          action: "auth.password_reset",
          targetType: "staff",
          targetId: record.staffId,
          actorStaffId: record.staffId,
        },
        tx,
      );
    });
    return { reset: true };
  }

  /** Signed-in change. Every session, this one included, is revoked (ADR-006 §7): sign in again. */
  async changePassword(
    principal: Principal,
    context: RequestContext,
    input: { currentPassword: string; newPassword: string },
  ): Promise<{ changed: true }> {
    const account = await this.accounts.findById(principal.id);
    if (!account?.passwordHash) throw new ApiException(ErrorCode.UNAUTHENTICATED);
    if (!(await verifyPassword(input.currentPassword, account.passwordHash))) {
      await this.accounts.recordFailedLogin(account.id);
      await this.audit.record(context, {
        action: "auth.password_change_failed",
        targetType: "staff",
        targetId: account.id,
        outcome: "FAILURE",
      });
      throw new ApiException(ErrorCode.INVALID_CREDENTIALS, {
        message: "The current password is not correct.",
      });
    }
    if (input.currentPassword === input.newPassword) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, {
        fields: { newPassword: "Choose a password you have not just used" },
      });
    }
    this.assertPasswordAllowed(input.newPassword, account.email, "newPassword");
    const passwordHash = await hashPassword(input.newPassword);
    await this.prisma.client.$transaction(async (tx) => {
      await this.accounts.setPassword(tx, account.id, passwordHash);
      await this.sessions.revokeAll([account.id], "PASSWORD_CHANGED", tx);
      await this.audit.record(
        context,
        { action: "auth.password_changed", targetType: "staff", targetId: account.id },
        tx,
      );
    });
    return { changed: true };
  }

  // ── Invitations (the only way a staff account is created, ADR-006 §1) ──────────────────────────────

  async invite(
    principal: Principal,
    context: RequestContext,
    input: {
      email: string;
      fullName: string;
      departmentId?: string | null;
      roleIds: readonly string[];
      reason: string;
    },
  ) {
    const email = normaliseEmail(input.email);
    const { account, token, expiresAt } = await this.prisma.client.$transaction(async (tx) => {
      if (await this.accounts.findByEmail(email, tx)) {
        throw new ApiException(ErrorCode.ALREADY_EXISTS, {
          message: "A staff account with this e-mail already exists.",
        });
      }
      if (
        input.departmentId &&
        !(await tx.staffDepartment.findUnique({ where: { id: input.departmentId } }))
      ) {
        throw new ApiException(ErrorCode.VALIDATION_FAILED, {
          fields: { departmentId: "Unknown department" },
        });
      }
      const created = await this.accounts.createInvited(tx, {
        email,
        fullName: input.fullName,
        departmentId: input.departmentId ?? null,
        actorId: principal.id,
      });
      await this.audit.record(
        context,
        {
          action: "staff.invited",
          targetType: "staff",
          targetId: created.id,
          permissionKey: "rbac.users.invite",
          after: publicStaff(created),
          reason: input.reason,
        },
        tx,
      );
      // Each role goes through the same checks as a direct assignment (rbac.roles.assign, ceiling, Super Admin rule).
      for (const roleId of new Set(input.roleIds)) {
        await this.staffAdmin.assignRole(
          principal,
          context,
          created.id,
          { roleId, reason: input.reason },
          tx,
        );
      }
      const issued = await this.issueAuthToken(tx, created.id, "INVITE", INVITATION_TTL_MS, principal.id);
      return { account: created, ...issued };
    });
    if (input.roleIds.length > 0) {
      await this.events.publish("staff.access-changed", {
        staffIds: [account.id],
        reduced: false,
        reason: "STAFF_INVITED",
      });
    }
    await this.sendInvitation(account.email, account.fullName, token, expiresAt);
    return { staff: publicStaff(account), invitationExpiresAt: expiresAt };
  }

  async resendInvitation(principal: Principal, context: RequestContext, staffId: string, reason: string) {
    const account = await this.staffAdmin.loadVisible(principal, staffId, "rbac.users.invite");
    await this.staffAdmin.assertMayActOn(principal, staffId);
    if (account.status !== "INVITED") {
      throw new ApiException(ErrorCode.INVALID_TRANSITION, {
        message: "Only a pending invitation can be resent.",
      });
    }
    const { token, expiresAt } = await this.prisma.client.$transaction(async (tx) => {
      await this.retireAuthTokens(tx, staffId, "INVITE");
      const issued = await this.issueAuthToken(tx, staffId, "INVITE", INVITATION_TTL_MS, principal.id);
      await this.audit.record(
        context,
        {
          action: "staff.invitation_resent",
          targetType: "staff",
          targetId: staffId,
          permissionKey: "rbac.users.invite",
          reason,
        },
        tx,
      );
      return issued;
    });
    await this.sendInvitation(account.email, account.fullName, token, expiresAt);
    return { invitationExpiresAt: expiresAt };
  }

  async inspectInvitation(token: string) {
    const record = await this.findAuthToken(token, "INVITE");
    if (!record || record.staff.status !== "INVITED") throw invalidToken();
    return { email: record.staff.email, fullName: record.staff.fullName, expiresAt: record.expiresAt };
  }

  /** Activates the account with its first password. */
  async acceptInvitation(context: RequestContext, input: { token: string; password: string }) {
    const record = await this.findAuthToken(input.token, "INVITE");
    if (!record || record.staff.status !== "INVITED") throw invalidToken();
    this.assertPasswordAllowed(input.password, record.staff.email);
    const passwordHash = await hashPassword(input.password);
    await this.prisma.client.$transaction(async (tx) => {
      const consumed = await tx.staffAuthToken.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) throw invalidToken();
      await this.accounts.activateWithPassword(tx, record.staffId, passwordHash);
      await this.audit.record(
        context,
        {
          action: "staff.invitation_accepted",
          targetType: "staff",
          targetId: record.staffId,
          actorStaffId: record.staffId,
        },
        tx,
      );
    });
    return { activated: true as const, email: record.staff.email };
  }

  // ── Sessions of other accounts (ADM-11) ─────────────────────────────────────────────────────

  async listStaffSessions(principal: Principal, staffId: string) {
    await this.staffAdmin.loadVisible(principal, staffId, "rbac.users.read");
    return this.sessions.listActive(staffId);
  }

  async revokeStaffSessions(
    principal: Principal,
    context: RequestContext,
    staffId: string,
    input: { sessionId?: string; reason: string },
  ) {
    this.staffAdmin.assertNotSelf(principal, staffId);
    await this.staffAdmin.loadVisible(principal, staffId, "rbac.sessions.revoke");
    await this.staffAdmin.assertMayActOn(principal, staffId);
    let revoked: number;
    if (input.sessionId) {
      const session = await this.sessions.findSession(staffId, input.sessionId);
      if (!session) throw new ApiException(ErrorCode.NOT_FOUND);
      revoked = (await this.sessions.revoke(session.id, "ADMIN_REVOKED")) ? 1 : 0;
    } else {
      revoked = await this.sessions.revokeAll([staffId], "ADMIN_REVOKED");
    }
    await this.audit.record(context, {
      action: "staff.sessions_revoked",
      targetType: "staff",
      targetId: staffId,
      permissionKey: "rbac.sessions.revoke",
      after: { sessionId: input.sessionId ?? "ALL", revoked },
      reason: input.reason,
    });
    return { revoked };
  }

  // ── Own sessions ────────────────────────────────────────────────────────────────────────────────────

  async listOwnSessions(principal: Principal) {
    const sessions = await this.sessions.listActive(principal.id);
    return sessions.map((session) => ({ ...session, current: session.id === principal.sessionId }));
  }

  async revokeOwnSession(principal: Principal, context: RequestContext, sessionId: string) {
    const session = await this.sessions.findSession(principal.id, sessionId);
    if (!session) throw new ApiException(ErrorCode.NOT_FOUND);
    const revoked = await this.sessions.revoke(session.id, "SELF_REVOKED");
    await this.audit.record(context, {
      action: "auth.session_revoked",
      targetType: "session",
      targetId: session.id,
    });
    return { revoked: revoked ? 1 : 0 };
  }

  async revokeOtherOwnSessions(principal: Principal, context: RequestContext) {
    const revoked = await this.sessions.revokeAll([principal.id], "SELF_REVOKED", undefined, {
      exceptSessionId: principal.sessionId,
    });
    await this.audit.record(context, {
      action: "auth.other_sessions_revoked",
      targetType: "staff",
      targetId: principal.id,
      after: { revoked },
    });
    return { revoked };
  }

  // ── Internals ───────────────────────────────────────────────────────────────────────────────────────

  private async completeSignIn(
    context: RequestContext,
    staffId: string,
    method: string,
    tx?: PrismaTx,
  ): Promise<IssuedTokens> {
    const tokens = await this.sessions.create(staffId, context, tx);
    await this.accounts.recordSuccessfulLogin(staffId, tx);
    await this.audit.record(
      context,
      {
        action: "auth.login_succeeded",
        targetType: "session",
        targetId: tokens.sessionId,
        actorStaffId: staffId,
        after: { method },
      },
      tx,
    );
    return tokens;
  }

  private async issueAuthToken(
    db: PrismaTx,
    staffId: string,
    purpose: AuthTokenPurpose,
    ttlMs: number,
    createdById: string | null = null,
  ) {
    const token = generateToken(TOKEN_KIND[purpose]);
    const expiresAt = new Date(Date.now() + ttlMs);
    await db.staffAuthToken.create({
      data: { staffId, purpose, tokenHash: this.security.hashToken(token), expiresAt, createdById },
    });
    return { token, expiresAt };
  }

  private async retireAuthTokens(db: PrismaTx, staffId: string, purpose: AuthTokenPurpose) {
    await db.staffAuthToken.updateMany({
      where: { staffId, purpose, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  }

  /** A live, unconsumed token of the purpose, with its account; null otherwise. */
  private async findAuthToken(token: string, purpose: AuthTokenPurpose) {
    if (!looksLikeToken(TOKEN_KIND[purpose], token)) return null;
    const record = await this.prisma.client.staffAuthToken.findUnique({
      where: { tokenHash: this.security.hashToken(token) },
      include: { staff: true },
    });
    if (!record || record.purpose !== purpose || record.consumedAt || record.expiresAt <= new Date())
      return null;
    return record;
  }

  private assertPasswordAllowed(password: string, email: string, field = "password") {
    const lowered = password.toLowerCase();
    if (lowered === email.toLowerCase() || lowered === email.split("@")[0]!.toLowerCase()) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, {
        fields: { [field]: "The password must not be your e-mail address" },
      });
    }
  }

  private link(path: string, token: string): string {
    return `${this.config.adminWebBaseUrl}${path}?token=${encodeURIComponent(token)}`;
  }

  private async sendInvitation(to: string, fullName: string, token: string, expiresAt: Date) {
    await this.sendEmail({
      to,
      template: "staff-invitation",
      subject: "You have been invited to the Last Promise Events admin",
      text: `Hello ${fullName},\n\nYou have been invited to the Last Promise Events admin panel.\n\nSet your password here (valid until ${expiresAt.toISOString()}):\n${this.link("/invite/accept", token)}`,
    });
  }

  /** E-mail failure never reveals anything to the caller; it is logged (without the message body). */
  private async sendEmail(message: { to: string; template: string; subject: string; text: string }) {
    try {
      await this.email.send(message);
    } catch (error) {
      this.logger.error({ err: error, template: message.template }, "e-mail could not be sent");
    }
  }
}
