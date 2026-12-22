import { cookies } from "next/headers";

import { SESSION_COOKIE } from "@/lib/auth/cookies";
import { getServerEnv } from "@/lib/server-env";

/**
 * Downloads a report export as CSV (Phase 10, D28.6) through admin-web's own origin. apps/api checks
 * reports.export and the report's read access on every request, applies the caller's scope inside the
 * query, records the export in the audit log and streams the file; this route only forwards the
 * signed-in staff member's bearer token and the date filters. Never cached.
 */
export const dynamic = "force-dynamic";

const REPORTS = new Set([
  "events",
  "bookings",
  "payments",
  "tickets",
  "leads",
  "follow-ups",
  "tasks",
  "expenses",
  "incidents",
  "staff-activity",
]);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILENAME =
  /^attachment; filename="lpe-[a-z-]+-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}(-event-[0-9a-f]{8})?\.csv"$/;

const plain = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
  });

export async function GET(request: Request, context: RouteContext<"/reports/download/[report]">) {
  const { report } = await context.params;
  if (!REPORTS.has(report)) return plain(404, "Unknown report.");
  const incoming = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const [key, pattern] of [
    ["from", DAY],
    ["to", DAY],
    ["eventId", UUID],
  ] as const) {
    const value = incoming.get(key);
    if (value && pattern.test(value)) query.set(key, value);
  }
  const env = getServerEnv();
  const token = (await cookies()).get(SESSION_COOKIE.api)?.value;
  if (env.ADMIN_AUTH_MODE !== "api" || !token) return plain(401, "Sign in to download reports.");
  const base = env.ADMIN_API_BASE_URL;
  if (!base) return plain(503, "The reports service is not configured.");

  let upstream: Response;
  try {
    upstream = await fetch(`${base.replace(/\/+$/, "")}/api/v1/admin/reports/exports/${report}?${query}`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    return plain(502, "The reports service did not respond. Try again.");
  }
  const type = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !type.startsWith("text/csv") || !upstream.body) {
    // Pass on the API's own explanation (a range that is too long, too many rows, no access).
    let message = "The export could not be prepared.";
    try {
      const body = (await upstream.json()) as {
        error?: { message?: string; details?: { message?: string }[] };
      };
      const details = (body.error?.details ?? []).map((detail) => detail.message).filter(Boolean);
      message = [body.error?.message, ...details].filter(Boolean).join(" ") || message;
    } catch {
      // Not JSON: keep the generic message.
    }
    const status = [401, 403, 404, 422].includes(upstream.status) ? upstream.status : 502;
    return plain(status, message);
  }
  const disposition = upstream.headers.get("content-disposition") ?? "";
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": FILENAME.test(disposition)
        ? disposition
        : `attachment; filename="lpe-${report}.csv"`,
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
