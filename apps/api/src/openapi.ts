import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from "@nestjs/swagger";

import { ERROR_CODES } from "./common/http/error-codes.js";

export const DOCS_PATH = "/api/v1/docs";
export const OPENAPI_JSON_PATH = "/api/v1/docs/openapi.json";

const errorEnvelopeSchema = {
  type: "object",
  required: ["success", "error", "requestId"],
  properties: {
    success: { type: "boolean", enum: [false] },
    error: {
      type: "object",
      required: ["code", "message", "details"],
      properties: {
        code: { type: "string", enum: Object.keys(ERROR_CODES) },
        message: { type: "string", description: "Safe for display. Clients branch on `code`." },
        details: {
          type: "array",
          items: {
            type: "object",
            required: ["path", "message"],
            properties: {
              path: { type: "string" },
              message: { type: "string" },
              code: { type: "string" },
            },
          },
        },
        fields: {
          type: "object",
          additionalProperties: { type: "string" },
          description: "VALIDATION_FAILED only: first message per field path.",
        },
      },
    },
    requestId: { type: "string" },
  },
} as const;

/** Builds the OpenAPI 3 document from the controllers and their zod (Standard Schema) metadata. */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle("Last Promise Events API")
    .setDescription(
      [
        "Versioned JSON API (`/api/v1`). Conventions: docs/architecture/API_DEVELOPMENT_GUIDE.md.",
        "",
        "Success: `{ success: true, data, meta?, requestId }`. Error: `{ success: false, error: { code, message, details, fields? }, requestId }`.",
        "Send `X-Request-Id` to correlate; it is echoed on every response.",
      ].join("\n"),
    )
    .setVersion("1")
    .addBearerAuth(
      {
        type: "http",
        scheme: "bearer",
        bearerFormat: "opaque",
        description: "Opaque session token (ADR-006).",
      },
      "session",
    )
    .build();

  const document = SwaggerModule.createDocument(app, config, { autoTagControllers: true });
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ApiErrorEnvelope: errorEnvelopeSchema as never },
  };
  // Every operation can fail with the standard error envelope.
  for (const pathItem of Object.values(document.paths)) {
    for (const operation of Object.values(pathItem)) {
      if (typeof operation !== "object" || operation === null || !("responses" in operation)) continue;
      const responses = (operation as { responses: Record<string, unknown> }).responses;
      for (const range of ["4XX", "5XX"]) {
        responses[range] ??= {
          description: "Error envelope",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ApiErrorEnvelope" } } },
        };
      }
    }
  }
  return document;
}

export function setupSwagger(app: INestApplication): void {
  const document = createOpenApiDocument(app);
  SwaggerModule.setup(DOCS_PATH.slice(1), app, document, {
    useGlobalPrefix: false,
    jsonDocumentUrl: OPENAPI_JSON_PATH.slice(1),
    yamlDocumentUrl: undefined,
    customSiteTitle: "Last Promise Events API",
    swaggerOptions: { validatorUrl: null, persistAuthorization: false },
  });
}
