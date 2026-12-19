/**
 * Liveness for the admin-web process (load balancer / systemd checks, ADR-010). Public and minimal: it does
 * not report configuration, versions or dependencies.
 */
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ status: "ok", service: "admin-web" });
}
