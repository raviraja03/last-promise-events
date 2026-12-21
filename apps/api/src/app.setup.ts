import type { IncomingMessage } from "node:http";

import { type INestApplication, VersioningType } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { Logger } from "nestjs-pino";

import { ApiException } from "./common/http/api-exception.js";
import { ErrorCode } from "./common/http/error-codes.js";
import { resolveRequestId } from "./common/http/request-id.js";
import type { AppConfig } from "./config/index.js";
import { CRM_ATTACHMENT_CONTENT_TYPES, CRM_ATTACHMENT_UPLOAD_PATH } from "./modules/crm/index.js";
import { MEDIA_UPLOAD_CONTENT_TYPES, MEDIA_UPLOAD_PATH } from "./modules/media/index.js";
import { PAYMENT_WEBHOOK_PATHS } from "./modules/payments/index.js";

/** The only routes that take a raw (non-JSON) body: file uploads, whose bytes are verified by content. */
const RAW_UPLOAD_ROUTES: readonly { readonly path: string; readonly types: readonly string[] }[] = [
  { path: MEDIA_UPLOAD_PATH, types: MEDIA_UPLOAD_CONTENT_TYPES },
  { path: CRM_ATTACHMENT_UPLOAD_PATH, types: CRM_ATTACHMENT_CONTENT_TYPES },
];
const RAW_UPLOAD_TYPES = [...new Set(RAW_UPLOAD_ROUTES.flatMap((route) => route.types))];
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
      allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id", "Idempotency-Key", "X-Booking-Token"],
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

  // JSON only: a body in any other format is refused before it is parsed. The exceptions are the upload
  // routes (media images, CRM attachments), which take raw bytes verified from their content.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const upload =
      req.method === "POST" &&
      RAW_UPLOAD_ROUTES.some((route) => req.path === route.path && req.is([...route.types]) !== false);
    if (BODY_METHODS.has(req.method) && hasBody(req) && !upload && !req.is("application/json")) {
      next(new ApiException(ErrorCode.UNSUPPORTED_MEDIA_TYPE));
      return;
    }
    next();
  });
  // Gateway webhooks are signed over their exact bytes, so those routes keep the raw body too (D25).
  // body-parser accepts `verify`; Nest's option type omits it, hence the typed variable.
  const jsonOptions = {
    limit: config.http.bodyLimit,
    verify: (req: IncomingMessage & { rawBody?: Buffer }, _res: unknown, buffer: Buffer) => {
      if (PAYMENT_WEBHOOK_PATHS.includes((req.url ?? "").split("?")[0] ?? ""))
        req.rawBody = Buffer.from(buffer);
    },
  };
  app.useBodyParser("json", jsonOptions);
  // Reaches only the upload routes: every other non-JSON body was refused above.
  app.useBodyParser("raw", { type: RAW_UPLOAD_TYPES, limit: config.media.maxBytes });

  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });

  if (config.swagger.enabled) setupSwagger(app);
  return app;
}
