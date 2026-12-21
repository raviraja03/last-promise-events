import { cookies } from "next/headers";

import { SESSION_COOKIE } from "@/lib/auth/cookies";
import { getServerEnv } from "@/lib/server-env";

/**
 * Downloads a private CRM attachment (Phase 6, D24) through admin-web's own origin. apps/api checks the
 * caller's access to the enquiry, lead or project the file belongs to on every request; this route only
 * forwards the signed-in staff member's bearer token. Always served as a download, never cached.
 */
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export async function GET(_request: Request, context: RouteContext<"/crm/attachments/[id]/file">) {
  const { id } = await context.params;
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  const env = getServerEnv();
  const token = (await cookies()).get(SESSION_COOKIE.api)?.value;
  if (env.ADMIN_AUTH_MODE !== "api" || !token) return new Response(null, { status: 401 });
  const base = env.ADMIN_API_BASE_URL;
  if (!base) return new Response(null, { status: 503 });

  let upstream: Response;
  try {
    upstream = await fetch(`${base.replace(/\/+$/, "")}/api/v1/admin/crm/attachments/${id}/file`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return new Response(null, { status: 502 });
  }
  const type = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !FILE_TYPES.has(type) || !upstream.body) {
    const status = [401, 403, 404].includes(upstream.status) ? upstream.status : 502;
    return new Response(null, { status });
  }
  return new Response(upstream.body, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": upstream.headers.get("content-disposition") ?? "attachment",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
