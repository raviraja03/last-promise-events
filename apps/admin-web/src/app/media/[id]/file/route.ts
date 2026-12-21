import { getSession } from "@/lib/auth/session";
import { getServerEnv } from "@/lib/server-env";

/**
 * Serves a media image to the admin screens from admin-web's own origin, so the admin Content Security
 * Policy can stay `img-src 'self'` instead of trusting the API's origin. Staff only (the proxy and the
 * session check below); the bytes come from apps/api's public media endpoint, which only ever serves
 * images whose type was verified from their bytes at upload.
 */
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function GET(_request: Request, context: RouteContext<"/media/[id]/file">) {
  const { id } = await context.params;
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  if (!(await getSession())) return new Response(null, { status: 401 });

  const base = getServerEnv().ADMIN_API_BASE_URL;
  if (!base) return new Response(null, { status: 503 });
  let upstream: Response;
  try {
    upstream = await fetch(`${base.replace(/\/+$/, "")}/api/v1/public/media/${id}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return new Response(null, { status: 502 });
  }
  const type = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !IMAGE_TYPES.has(type) || !upstream.body) {
    return new Response(null, { status: upstream.status === 404 ? 404 : 502 });
  }
  return new Response(upstream.body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, max-age=86400",
      "Content-Security-Policy": "default-src 'none'",
      ...(upstream.headers.get("etag") ? { ETag: upstream.headers.get("etag")! } : {}),
    },
  });
}
