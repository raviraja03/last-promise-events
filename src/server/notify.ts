import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { sendEmail } from "@/server/email";
import { db } from "@/server/http";

type Notice = { app: "CONSUMER" | "PARTNER"; type: string; title: string; body: string; data?: Record<string, string>; businessId?: string };

/** In-app notification for one user. Push delivery is not set up yet (needs a development build + push credentials). */
export async function notifyUser(userId: string, notice: Notice, tx: Prisma.TransactionClient = db()) {
  await tx.notification.create({ data: { userId, app: notice.app, type: notice.type, title: notice.title, body: notice.body, data: notice.data, businessId: notice.businessId } });
}

/** Notifies every active OWNER/MANAGER of a business in the Partner app. */
export async function notifyBusiness(businessId: string, notice: Omit<Notice, "app" | "businessId">, tx: Prisma.TransactionClient = db()) {
  const members = await tx.businessMember.findMany({ where: { businessId, status: "ACTIVE", role: { in: ["OWNER", "MANAGER"] } }, select: { userId: true } });
  if (members.length) {
    await tx.notification.createMany({ data: members.map((m) => ({ userId: m.userId, app: "PARTNER", businessId, type: notice.type, title: notice.title, body: notice.body, data: notice.data })) });
  }
}

/** Platform admins are configured by ADMIN_EMAIL (website admin). They are told by email; failures are logged, not thrown. */
export async function notifyAdmins(subject: string, text: string) {
  const to = process.env.ADMIN_EMAIL?.trim();
  if (!to) return;
  try {
    await sendEmail({ to, subject: `[LAST PROMISE admin] ${subject}`, text });
  } catch {
    console.error(JSON.stringify({ event: "admin_notification_failed", subject }));
  }
}

export async function audit(entry: { actorUserId?: string | null; actorType: "USER" | "ADMIN" | "SYSTEM"; action: string; entityType: string; entityId: string; metadata?: Record<string, unknown> }, tx: Prisma.TransactionClient = db()) {
  await tx.auditLog.create({ data: { actorUserId: entry.actorUserId ?? null, actorType: entry.actorType, action: entry.action, entityType: entry.entityType, entityId: entry.entityId, metadata: entry.metadata as Prisma.InputJsonValue | undefined } });
}
