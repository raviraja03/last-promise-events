import { Injectable } from "@nestjs/common";

import { PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";

export type StaffStatus = "INVITED" | "ACTIVE" | "SUSPENDED" | "DEACTIVATED";

/** Account lockout (ADR-006 / TRD §7): this many consecutive failures locks sign-in for LOCKOUT_MINUTES. */
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** The account fields safe to return from the API (never the password hash or lockout internals). */
export function publicStaff(account: {
  id: string;
  email: string;
  fullName: string;
  status: string;
  departmentId: string | null;
  mfaEnabledAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  department?: { id: string; key: string; name: string } | null;
}) {
  return {
    id: account.id,
    email: account.email,
    fullName: account.fullName,
    status: account.status as StaffStatus,
    department: account.department
      ? { id: account.department.id, key: account.department.key, name: account.department.name }
      : null,
    mfaEnabled: account.mfaEnabledAt !== null,
    lastLoginAt: account.lastLoginAt,
    createdAt: account.createdAt,
  };
}

/** Data access for staff_accounts and staff_departments (owned by this module). */
@Injectable()
export class StaffAccountsService {
  private readonly prisma: PrismaService;

  constructor(prisma: PrismaService) {
    this.prisma = prisma;
  }

  findByEmail(email: string, tx?: PrismaTx) {
    return (tx ?? this.prisma.client).staffAccount.findUnique({ where: { email: normaliseEmail(email) } });
  }

  findById(id: string, tx?: PrismaTx) {
    return (tx ?? this.prisma.client).staffAccount.findUnique({
      where: { id },
      include: { department: true },
    });
  }

  async createInvited(
    tx: PrismaTx,
    input: { email: string; fullName: string; departmentId?: string | null; actorId: string | null },
  ) {
    return tx.staffAccount.create({
      data: {
        email: normaliseEmail(input.email),
        fullName: input.fullName,
        status: "INVITED",
        departmentId: input.departmentId ?? null,
        createdById: input.actorId,
      },
      include: { department: true },
    });
  }

  /** Creates an ACTIVE account with a password (the one-time `seed:super-admin` CLI only). */
  async createActive(tx: PrismaTx, input: { email: string; fullName: string; passwordHash: string }) {
    return tx.staffAccount.create({
      data: {
        email: normaliseEmail(input.email),
        fullName: input.fullName,
        status: "ACTIVE",
        statusChangedAt: new Date(),
        passwordHash: input.passwordHash,
        passwordChangedAt: new Date(),
      },
    });
  }

  async activateWithPassword(tx: PrismaTx, id: string, passwordHash: string) {
    return tx.staffAccount.update({
      where: { id },
      data: {
        status: "ACTIVE",
        statusChangedAt: new Date(),
        passwordHash,
        passwordChangedAt: new Date(),
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
  }

  async setPassword(tx: PrismaTx, id: string, passwordHash: string) {
    return tx.staffAccount.update({
      where: { id },
      data: { passwordHash, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    });
  }

  /** Replaces the hash only (re-hash on login after a parameter change, ADR-006 §6). */
  async rehashPassword(id: string, passwordHash: string) {
    await this.prisma.client.staffAccount.update({ where: { id }, data: { passwordHash } });
  }

  /** Counts a failed sign-in step. Returns true when this failure locked the account. */
  async recordFailedLogin(id: string): Promise<boolean> {
    return this.prisma.client.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ failed_login_count: number }[]>`
        SELECT failed_login_count FROM staff_accounts WHERE id = ${id}::uuid FOR UPDATE`;
      const count = (row?.failed_login_count ?? 0) + 1;
      const lock = count >= MAX_FAILED_LOGINS;
      await tx.staffAccount.update({
        where: { id },
        data: lock
          ? { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCKOUT_MINUTES * 60_000) }
          : { failedLoginCount: count },
      });
      return lock;
    });
  }

  async recordSuccessfulLogin(id: string, tx?: PrismaTx) {
    await (tx ?? this.prisma.client).staffAccount.update({
      where: { id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
  }

  async setMfaEnabled(tx: PrismaTx, id: string, enabled: boolean) {
    await tx.staffAccount.update({ where: { id }, data: { mfaEnabledAt: enabled ? new Date() : null } });
  }

  async setStatus(tx: PrismaTx, id: string, status: StaffStatus, reason: string) {
    return tx.staffAccount.update({
      where: { id },
      data: { status, statusReason: reason, statusChangedAt: new Date() },
      include: { department: true },
    });
  }

  /** Row locks for the last-Super-Admin check (ADR-007 §4: SELECT … FOR UPDATE in the same transaction). */
  async lockForUpdate(tx: PrismaTx, ids: readonly string[]): Promise<{ id: string; status: string }[]> {
    if (ids.length === 0) return [];
    return tx.$queryRaw<{ id: string; status: string }[]>`
      SELECT id::text AS id, status FROM staff_accounts WHERE id = ANY(${[...ids]}::uuid[]) ORDER BY id FOR UPDATE`;
  }

  /** Active staff for assignment pickers (Phase 6): ID, name and e-mail only, by name. */
  async activeDirectory(): Promise<{ id: string; fullName: string; email: string }[]> {
    return this.prisma.client.staffAccount.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, fullName: true, email: true },
      orderBy: [{ fullName: "asc" }, { id: "asc" }],
      take: 500,
    });
  }

  /** An ACTIVE staff member's name and e-mail (escalation e-mails, D27), or null. */
  async activeContact(
    id: string,
    tx?: PrismaTx,
  ): Promise<{ id: string; fullName: string; email: string } | null> {
    return (tx ?? this.prisma.client).staffAccount.findFirst({
      where: { id, status: "ACTIVE" },
      select: { id: true, fullName: true, email: true },
    });
  }

  /** True when every ID is an ACTIVE staff account (assignees, managers, team members). */
  async allActive(ids: readonly string[], tx?: PrismaTx): Promise<boolean> {
    const wanted = [...new Set(ids)];
    if (wanted.length === 0) return true;
    const found = await (tx ?? this.prisma.client).staffAccount.count({
      where: { id: { in: wanted }, status: "ACTIVE" },
    });
    return found === wanted.length;
  }

  /** Display names for staff IDs (any status), for lists that show who is assigned or acted. */
  async namesOf(ids: readonly (string | null | undefined)[]): Promise<Map<string, string>> {
    const wanted = [...new Set(ids.filter((id): id is string => typeof id === "string"))];
    if (wanted.length === 0) return new Map();
    const rows = await this.prisma.client.staffAccount.findMany({
      where: { id: { in: wanted } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((row) => [row.id, row.fullName]));
  }

  /** Audit rows with the acting staff member's name, for activity histories. */
  async withActorNames<T extends { actorStaffId: string | null }>(
    rows: readonly T[],
  ): Promise<(T & { actorName: string | null })[]> {
    const names = await this.namesOf(rows.map((row) => row.actorStaffId));
    return rows.map((row) => ({
      ...row,
      actorName: row.actorStaffId ? (names.get(row.actorStaffId) ?? null) : null,
    }));
  }

  async bumpPermissionsVersion(ids: readonly string[]) {
    if (ids.length === 0) return;
    await this.prisma.client.staffAccount.updateMany({
      where: { id: { in: [...ids] } },
      data: { permissionsVersion: { increment: 1 } },
    });
  }
}
