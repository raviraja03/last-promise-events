/**
 * Runs once when the server starts. Validates the environment so a misconfigured server (for example,
 * the development placeholder under NODE_ENV=production) refuses to start instead of failing per request.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { parseAdminEnv } = await import("./lib/env");
  const env = parseAdminEnv(process.env);
  if (env.ADMIN_AUTH_MODE === "development-placeholder") {
    console.warn(
      "[admin-web] DEVELOPMENT PLACEHOLDER AUTH IS ON: no credentials are checked. Never use outside local development.",
    );
  }
}
