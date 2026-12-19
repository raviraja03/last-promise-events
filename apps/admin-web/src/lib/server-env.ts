import "server-only";

import { parseAdminEnv, type AdminEnv } from "./env";

let cached: AdminEnv | undefined;

/**
 * Validated environment, read once per server process. Throws `InvalidEnvironmentError` on bad
 * configuration; `src/instrumentation.ts` calls this at startup so the server fails fast.
 */
export function getServerEnv(): AdminEnv {
  cached ??= parseAdminEnv(process.env);
  return cached;
}
