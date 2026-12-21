import { Injectable } from "@nestjs/common";

import type { RequestContext } from "../../common/auth/index.js";
import { PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { generateToken, looksLikeToken, SecurityService } from "../../infrastructure/security/index.js";

/** Staff session lifetimes (ADR-006 §3, accepted in D22). */
export const ACCESS_TOKEN_TTL_MS = 15 * 60_000;
export const SESSION_IDLE_TTL_MS = 30 * 60_000;
export const SESSION_ABSOLUTE_TTL_MS = 12 * 60 * 60_000;
/** A refresh token presented again within this window gets the same successor pair (concurrent tabs). */
export const REFRESH_REUSE_GRACE_MS = 10_000;
/** The idle expiry slides at most once per interval, to keep writes off the hot path. */
const IDLE_TOUCH_INTERVAL_MS = 60_000;

export interface IssuedTokens {
  readonly sessionId: string;
  readonly accessToken: string;
  readonly accessExpiresAt: Date;
  readonly refreshToken: string;
  readonly idleExpiresAt: Date;
  readonly absoluteExpiresAt: Date;
}

export type RefreshOutcome =
  | { readonly kind: "issued"; readonly tokens: IssuedTokens; readonly staffId: string }
  | { readonly kind: "invalid" }
  | { readonly kind: "reuse"; readonly staffId: string; readonly sessionId: string };

const earliest = (a: Date, b: Date) => (a.getTime() <= b.getTime() ? a : b);

/**
 * Opaque staff sessions (ADR-006 §3): a 15-minute access token and a rotating refresh token, both stored
 * only as keyed hashes. A refresh token is single use; presenting a rotated one after the grace window
 * is treated as theft and revokes the whole session.
 */
@Injectable()
export class StaffSessionsService {
  private readonly prisma: PrismaService;
  private readonly security: SecurityService;

  constructor(prisma: PrismaService, security: SecurityService) {
    this.prisma = prisma;
    this.security = security;
  }

  async create(staffId: string, context: RequestContext, tx?: PrismaTx): Promise<IssuedTokens> {
    const db = tx ?? this.prisma.client;
    const now = Date.now();
    const absoluteExpiresAt = new Date(now + SESSION_ABSOLUTE_TTL_MS);
    const accessToken = generateToken("staffAccess");
    const refreshToken = generateToken("staffRefresh");
    const accessExpiresAt = new Date(now + ACCESS_TOKEN_TTL_MS);
    const idleExpiresAt = new Date(now + SESSION_IDLE_TTL_MS);
    const session = await db.staffSession.create({
      data: {
        staffId,
        accessTokenHash: this.security.hashToken(accessToken),
        accessExpiresAt,
        idleExpiresAt,
        absoluteExpiresAt,
        ipHash: this.security.hashIp(context.ip),
        userAgent: context.userAgent ?? null,
        refreshTokens: { create: { tokenHash: this.security.hashToken(refreshToken) } },
      },
    });
    return {
      sessionId: session.id,
      accessToken,
      accessExpiresAt,
      refreshToken,
      idleExpiresAt,
      absoluteExpiresAt,
    };
  }

  /** The live session for an access token, with its account; slides the idle expiry. Null when not valid. */
  async resolveAccess(token: string) {
    if (!looksLikeToken("staffAccess", token)) return null;
    const session = await this.prisma.client.staffSession.findUnique({
      where: { accessTokenHash: this.security.hashToken(token) },
      include: { staff: true },
    });
    if (!session || session.revokedAt) return null;
    const now = new Date();
    if (session.accessExpiresAt <= now) return null;
    if (session.idleExpiresAt <= now || session.absoluteExpiresAt <= now) {
      await this.revoke(session.id, "EXPIRED");
      return null;
    }
    if (now.getTime() - session.lastUsedAt.getTime() >= IDLE_TOUCH_INTERVAL_MS) {
      const idleExpiresAt = earliest(
        new Date(now.getTime() + SESSION_IDLE_TTL_MS),
        session.absoluteExpiresAt,
      );
      await this.prisma.client.staffSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { lastUsedAt: now, idleExpiresAt },
      });
      return { ...session, lastUsedAt: now, idleExpiresAt };
    }
    return session;
  }

  async refresh(token: string): Promise<RefreshOutcome> {
    if (!looksLikeToken("staffRefresh", token)) return { kind: "invalid" };
    const tokenHash = this.security.hashToken(token);
    return this.prisma.client.$transaction(async (tx) => {
      // Serialises concurrent presentations of the same refresh token.
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id::text AS id FROM staff_refresh_tokens WHERE token_hash = ${tokenHash} FOR UPDATE`;
      if (!locked) return { kind: "invalid" } as const;
      const record = await tx.staffRefreshToken.findUniqueOrThrow({
        where: { id: locked.id },
        include: { session: { include: { staff: true } } },
      });
      const { session } = record;
      const now = new Date();
      if (session.revokedAt) return { kind: "invalid" } as const;
      if (session.idleExpiresAt <= now || session.absoluteExpiresAt <= now) {
        await this.revoke(session.id, "EXPIRED", tx);
        return { kind: "invalid" } as const;
      }
      if (session.staff.status !== "ACTIVE") {
        await this.revoke(session.id, "ACCOUNT_INACTIVE", tx);
        return { kind: "invalid" } as const;
      }

      if (record.rotatedAt) {
        const withinGrace = now.getTime() - record.rotatedAt.getTime() <= REFRESH_REUSE_GRACE_MS;
        if (withinGrace && record.replayCipher) {
          const replay = this.parseReplay(session.id, record.replayCipher);
          // Only while the successor is still the session's current pair.
          if (replay && this.security.hashToken(replay.accessToken) === session.accessTokenHash) {
            return { kind: "issued", tokens: replay, staffId: session.staffId } as const;
          }
        }
        await this.revoke(session.id, "REFRESH_REUSE", tx);
        return { kind: "reuse", staffId: session.staffId, sessionId: session.id } as const;
      }

      const accessToken = generateToken("staffAccess");
      const refreshToken = generateToken("staffRefresh");
      const accessExpiresAt = earliest(
        new Date(now.getTime() + ACCESS_TOKEN_TTL_MS),
        session.absoluteExpiresAt,
      );
      const idleExpiresAt = earliest(
        new Date(now.getTime() + SESSION_IDLE_TTL_MS),
        session.absoluteExpiresAt,
      );
      const tokens: IssuedTokens = {
        sessionId: session.id,
        accessToken,
        accessExpiresAt,
        refreshToken,
        idleExpiresAt,
        absoluteExpiresAt: session.absoluteExpiresAt,
      };
      // Older replay payloads are dropped: only the latest rotation can be replayed.
      await tx.staffRefreshToken.updateMany({
        where: { sessionId: session.id, replayCipher: { not: null } },
        data: { replayCipher: null },
      });
      await tx.staffRefreshToken.update({
        where: { id: record.id },
        data: {
          rotatedAt: now,
          replayCipher: this.security.encryptReplay(session.id, JSON.stringify(tokens)),
        },
      });
      await tx.staffRefreshToken.create({
        data: { sessionId: session.id, tokenHash: this.security.hashToken(refreshToken) },
      });
      await tx.staffSession.update({
        where: { id: session.id },
        data: {
          accessTokenHash: this.security.hashToken(accessToken),
          accessExpiresAt,
          idleExpiresAt,
          lastUsedAt: now,
        },
      });
      return { kind: "issued", tokens, staffId: session.staffId } as const;
    });
  }

  async revoke(sessionId: string, reason: string, tx?: PrismaTx): Promise<boolean> {
    const result = await (tx ?? this.prisma.client).staffSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: reason.slice(0, 40) },
    });
    return result.count > 0;
  }

  /** Revokes every live session of the given staff (ADR-006 §7). Returns how many were revoked. */
  async revokeAll(
    staffIds: readonly string[],
    reason: string,
    tx?: PrismaTx,
    options: { exceptSessionId?: string } = {},
  ): Promise<number> {
    if (staffIds.length === 0) return 0;
    const result = await (tx ?? this.prisma.client).staffSession.updateMany({
      where: {
        staffId: { in: [...staffIds] },
        revokedAt: null,
        ...(options.exceptSessionId ? { id: { not: options.exceptSessionId } } : {}),
      },
      data: { revokedAt: new Date(), revokeReason: reason.slice(0, 40) },
    });
    return result.count;
  }

  /** Live sessions, newest first. Never returns token hashes. */
  listActive(staffId: string) {
    const now = new Date();
    return this.prisma.client.staffSession.findMany({
      where: { staffId, revokedAt: null, idleExpiresAt: { gt: now }, absoluteExpiresAt: { gt: now } },
      select: {
        id: true,
        createdAt: true,
        lastUsedAt: true,
        idleExpiresAt: true,
        absoluteExpiresAt: true,
        userAgent: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  findSession(staffId: string, sessionId: string) {
    return this.prisma.client.staffSession.findFirst({ where: { id: sessionId, staffId } });
  }

  private parseReplay(sessionId: string, cipher: string): IssuedTokens | null {
    try {
      const raw = JSON.parse(this.security.decryptReplay(sessionId, cipher)) as Record<string, string>;
      return {
        sessionId: raw.sessionId!,
        accessToken: raw.accessToken!,
        accessExpiresAt: new Date(raw.accessExpiresAt!),
        refreshToken: raw.refreshToken!,
        idleExpiresAt: new Date(raw.idleExpiresAt!),
        absoluteExpiresAt: new Date(raw.absoluteExpiresAt!),
      };
    } catch {
      return null;
    }
  }
}
