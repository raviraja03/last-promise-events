import type { IncomingMessage, ServerResponse } from "node:http";

import type { Params } from "nestjs-pino";
import { stdTimeFunctions } from "pino";

import { resolveRequestId } from "./common/http/request-id.js";
import type { AppConfig } from "./config/index.js";

/**
 * Structured JSON logs (pino), one line per event, every request line carrying `reqId`. Headers and
 * bodies are never logged: the request serializer keeps only id, method, URL and remote address.
 */
export function loggerOptions(config: AppConfig): Params {
  return {
    pinoHttp: {
      level: config.logLevel,
      base: { service: config.role === "worker" ? "worker" : "api", env: config.environment },
      timestamp: stdTimeFunctions.isoTime,
      genReqId: resolveRequestId,
      customAttributeKeys: { reqId: "reqId" },
      serializers: {
        req: (req: IncomingMessage & { id?: string; raw?: IncomingMessage; remoteAddress?: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
          remoteAddress: req.remoteAddress,
        }),
        res: (res: ServerResponse & { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
      autoLogging: { ignore: (req) => req.url === "/api/v1/health/live" },
    },
  };
}
