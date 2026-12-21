import { type INestApplication, VersioningType } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { Logger } from "nestjs-pino";

import { ApiException } from "./common/http/api-exception.js";
import { ErrorCode } from "./common/http/error-codes.js";
import { resolveRequestId } from "./common/http/request-id.js";
import type { AppConfig } from "./config/index.js";
import { MEDIA_UPLOAD_CONTENT_TYPES, MEDIA_UPLOAD_PATH } from "./modules/media/index.js";
import { DOCS_PATH, setupSwagger } from "./openapi.js";

export const API_PREFIX = "api";

/** JSON responses render nothing, so they get the tightest policy possible. */
const apiHelmet = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
    },
  },
  crossOriginResourcePolicy: { policy: "same-site" },
  frameguard: { action: "deny" },
  referrerPolicy: { policy: "no-referrer" },
});

/** Swagger UI (non-production by default) needs its own scripts and styles. */
const docsHelmet = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      objectSrc: ["'none'"],
    },
  },
  frameguard: { action: "deny" },
  referrerPolicy: { policy: "no-referrer" },
});

const BODY_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function hasBody(req: Request): boolean {
  const length = req.headers["content-length"];
  return (length !== undefined && length !== "0") || req.headers["transfer-encoding"] !== undefined;
}

/**
 * Applies everything that is not a Nest provider: logger, proxy trust, body parsing, security headers,
 * CORS, versioning and Swagger. Shared by main.ts and the tests, so tests exercise the real pipeline.
 */
export function configureApp(app: NestExpressApplication, config: AppConfig): INestApplication {
  app.useLogger(app.get(Logger));
  app.flushLogs();

  const express = app.getHttpAdapter().getInstance();
  express.disable("x-powered-by");
  // RISK-S04 lesson: never trust X-Forwarded-For unless a known proxy is in front (default: off).
  express.set("trust proxy", config.http.trustProxy);
  // Responses are no-store; ETags would only invite conditional requests on private data.
  express.set("etag", false);

  // Correlation ID first, so even requests rejected before routing (bad JSON, oversized body) carry
  // it. pino-http reuses req.id when it logs the request.
  app.use((req: Request & { id?: string }, res: Response, next: NextFunction) => {
    req.id = resolveRequestId(req, res);
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    const isDocs = req.path === DOCS_PATH || req.path.startsWith(`${DOCS_PATH}/`);
    if (!isDocs) res.setHeader("Cache-Control", "no-store");
    (isDocs ? docsHelmet : apiHelmet)(req, res, next);
  });

  // Before any rejection below, so browser clients on allow-listed origins can read error bodies.
  if (config.http.corsAllowedOrigins.length > 0) {
    app.enableCors({
      origin: [...config.http.corsAllowedOrigins],
      credentials: true,
      methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id", "Idempotency-Key"],
      exposedHeaders: ["X-Request-Id", "Retry-After"],
      maxAge: 600,
    });
  }

  // Everything this service serves lives under /api/. Anything else is a JSON 404, not Express's HTML page.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    next(
      req.path === "/api" || req.path.startsWith("/api/") ? undefined : new ApiException(ErrorCode.NOT_FOUND),
    );
  });

  // JSON only: a body in any other format is refused before it is parsed. The one exception is the
  // image upload route, which takes raw bytes (verified from their content by the media module).
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const imageUpload =
      req.method === "POST" && req.path === MEDIA_UPLOAD_PATH && req.is(MEDIA_UPLOAD_CONTENT_TYPES) !== false;
    if (BODY_METHODS.has(req.method) && hasBody(req) && !imageUpload && !req.is("application/json")) {
      next(new ApiException(ErrorCode.UNSUPPORTED_MEDIA_TYPE));
      return;
    }
    next();
  });
  app.useBodyParser("json", { limit: config.http.bodyLimit });
  // Reaches only the upload route: every other non-JSON body was refused above.
  app.useBodyParser("raw", { type: MEDIA_UPLOAD_CONTENT_TYPES, limit: config.media.maxBytes });

  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });

  if (config.swagger.enabled) setupSwagger(app);
  return app;
}
