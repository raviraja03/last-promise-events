import { ConfigValidationError, loadConfig, productionWarnings } from "../config/index.js";

/**
 * Environment validation for deploys (D30): `npm run check:env --workspace apps/api` (or
 * `node dist/cli/check-env.js`) with the service's environment loaded. Exits 1 on any problem.
 * Prints variable names and rules only, never values.
 */
function main(): void {
  try {
    const config = loadConfig(process.env);
    const summary = [
      `environment=${config.environment}`,
      `role=${config.role}`,
      `database=${config.database.url ? "set" : "unset"}`,
      `queue=${config.notifications.redisUrl ? "bullmq" : "poller"}`,
      `storage=${config.media.storage}`,
      `email=${config.email.transport}`,
      `payments=${config.payments.provider}`,
      `trustProxy=${String(config.http.trustProxy)}`,
    ];
    process.stdout.write(`Environment OK: ${summary.join(" ")}\n`);
    for (const warning of productionWarnings(config)) process.stdout.write(`WARNING: ${warning}\n`);
    const generated = [
      ...config.staffAuth.ephemeralSecrets,
      ...config.payments.ephemeralSecrets,
      ...config.tickets.ephemeralSecrets,
    ];
    if (generated.length > 0) {
      process.stdout.write(`WARNING: generated per process (not persistent): ${generated.join(", ")}\n`);
    }
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

main();
