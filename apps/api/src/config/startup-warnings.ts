import type { AppConfig } from "./env.schema.js";

/**
 * Settings that are legal but unsafe in production, logged once at start-up (D29). They are warnings,
 * not refusals, because the right value depends on how the host is laid out.
 */
export function productionWarnings(config: AppConfig): string[] {
  if (!config.isProduction) return [];
  const warnings: string[] = [];
  if (config.isStaging) {
    warnings.push(
      "APP_ENV=staging: the fake payment gateway (test mode) and its checkout simulator are enabled. " +
        "Never point real customers or production DNS at this deployment.",
    );
  }
  if (config.http.trustProxy === false) {
    warnings.push(
      "TRUST_PROXY is false: the API sees every request as coming from the admin web server or the reverse " +
        "proxy, so all staff share one rate-limit bucket (sign-in lock-out for everyone) and audit logs record " +
        'the proxy address. Set TRUST_PROXY to "loopback" or the hop count of the proxies in front of the API.',
    );
  }
  return warnings;
}
